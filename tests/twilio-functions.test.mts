// Tests for twilio/functions (sales line routing) and the relay's sales line events.
// Run: npm run test:twilio
// - TwiML: built with a small stand-in for Twilio's helper (same method names and output). Set
//   TWILIO_LIB to the path of an installed `twilio` package to build with the real helper instead.
// - Throwaway secrets made here, fake numbers built at run time, local fakes only: no network.
import { createRequire } from 'node:module';
import { randomBytes } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { makeHandler, verifySignature, parsePhoneEvent, TWILIO_ISSUER } from '../netlify/functions/lead-hook.mts';

const require = createRequire(import.meta.url);
const DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'twilio', 'functions');
let fails = 0;
const ok = (cond: boolean, msg: string) => { console.log(`${cond ? 'PASS' : 'FAIL'} ${msg}`); if (!cond) fails++; };

// ---------------------------------------------------------------- TwiML helper
type Attrs = Record<string, string | number | boolean>;
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
class Node {
  kids: Node[] = [];
  name: string;
  attrs: Attrs;
  text?: string;
  constructor(name: string, attrs: Attrs = {}, text?: string) { this.name = name; this.attrs = attrs; this.text = text; }
  add(name: string, attrs?: Attrs | string, text?: string) {
    if (typeof attrs === 'string') { text = attrs; attrs = {}; }
    const n = new Node(name, attrs || {}, text);
    this.kids.push(n);
    return n;
  }
  xml(): string {
    const a = Object.entries(this.attrs).map(([k, v]) => ` ${k}="${esc(String(v))}"`).join('');
    const inner = (this.text !== undefined ? esc(this.text) : '') + this.kids.map((k) => k.xml()).join('');
    return inner ? `<${this.name}${a}>${inner}</${this.name}>` : `<${this.name}${a}/>`;
  }
}
class FakeVoiceResponse extends Node {
  constructor() { super('Response'); }
  dial(a: Attrs) { const d = this.add('Dial', a); return { number: (na: Attrs, n: string) => d.add('Number', na, n) }; }
  gather(a: Attrs) { const g = this.add('Gather', a); return { say: (t: string) => g.add('Say', t) }; }
  say(t: string) { this.add('Say', t); }
  hangup() { this.add('Hangup'); }
  redirect(a: Attrs, url: string) { this.add('Redirect', a, url); }
  record(a: Attrs) { this.add('Record', a); }
  toString() { return `<?xml version="1.0" encoding="UTF-8"?>${this.xml()}`; }
}
const lib = process.env.TWILIO_LIB ? require(process.env.TWILIO_LIB) : null;
(globalThis as any).Twilio = { twiml: { VoiceResponse: lib ? lib.twiml.VoiceResponse : FakeVoiceResponse } };
console.log(`TwiML helper: ${lib ? 'real twilio package' : 'built-in stand-in'}`);
(globalThis as any).Runtime = { getFunctions: () => ({ 'lead-event': { path: join(DIR, 'lead-event.js') } }) };

const fn = (name: string) => require(join(DIR, `${name}.js`));
const run = (name: string, context: object, event: object) =>
  new Promise<string>((resolve, reject) => {
    const r = fn(name).handler(context, event, (err: unknown, out: unknown) => (err ? reject(err) : resolve(String(out))));
    if (r && typeof r.catch === 'function') r.catch(reject);
  });
const body = (xml: string) => xml.replace(/^<\?xml[^>]*\?>/, '');

// Fake numbers built at run time from the 555-01xx range set aside for fiction.
const fakeNumber = (i: number) => ['+1', '808', '555', '01', String(10 + i)].join('');
const SECRET = randomBytes(32).toString('hex');
const NETLIFY_SECRET = randomBytes(32).toString('hex');
const CALL_SID = 'CA' + randomBytes(16).toString('hex');
const CTX = { AGENT_1: fakeNumber(1), AGENT_2: fakeNumber(2), AGENT_3: fakeNumber(3), AGENT_4: fakeNumber(4), LEAD_HOOK_URL: 'https://site.invalid/api/lead-hook', LEAD_HOOK_SECRET: SECRET };

// Every relay call made by the functions lands here, then goes through the real relay handler.
type Sent = { url: string; headers: Record<string, string>; body: string };
let sent: Sent[] = [];
let relayStatus: number[] = [];
let logged: string[] = [];
const asText = (b: unknown) => (b instanceof Uint8Array ? new TextDecoder().decode(b) : String(b));
const leadLogFetch = (async (_url: string, init: RequestInit) => { logged.push(asText(init.body)); return new Response('ok', { status: 200 }); }) as unknown as typeof fetch;
const relay = makeHandler((k) => ({ LEAD_HOOK_JWS_SECRET: NETLIFY_SECRET, LEAD_HOOK_TWILIO_SECRET: SECRET, LEAD_LOG_URL: 'https://lead-log.invalid/exec?k=t' } as Record<string, string>)[k], leadLogFetch, () => {});
let relayDown = false;
(globalThis as any).fetch = async (url: string, init: RequestInit) => {
  const headers = Object.fromEntries(Object.entries(init.headers as Record<string, string>).map(([k, v]) => [k.toLowerCase(), v]));
  sent.push({ url, headers, body: String(init.body) });
  if (relayDown) throw new Error('network');
  const res = await relay(new Request(url, { method: 'POST', headers, body: init.body as string }));
  relayStatus.push(res.status);
  return res;
};
const reset = () => { sent = []; relayStatus = []; logged = []; relayDown = false; };

// ---------------------------------------------------------------- source checks
const sources = readdirSync(DIR).filter((f) => f.endsWith('.js'));
ok(sources.sort().join(',') === 'after-dial.js,incoming.js,lead-event.js,screen-result.js,screen.js,voicemail-done.js', `function files: ${sources.join(', ')}`);
ok(sources.every((f) => !/\d{7,}|\(\d{3}\)\s?\d{3}/.test(readFileSync(join(DIR, f), 'utf8'))), 'no phone numbers in twilio/functions');
ok(sources.every((f) => !/[\u2013\u2014]/.test(readFileSync(join(DIR, f), 'utf8'))), 'no em or en dashes in twilio/functions');

// ---------------------------------------------------------------- incoming
{
  const x = body(await run('incoming', CTX, { From: fakeNumber(9), CallSid: CALL_SID }));
  ok(x === `<Response><Dial timeout="20" answerOnBridge="true" action="/after-dial"><Number url="/screen">${CTX.AGENT_1}</Number><Number url="/screen">${CTX.AGENT_2}</Number><Number url="/screen">${CTX.AGENT_3}</Number><Number url="/screen">${CTX.AGENT_4}</Number></Dial></Response>`,
    'incoming: one <Dial timeout 20 answerOnBridge action /after-dial> with 4 <Number url=/screen> from AGENT_1..4');
  ok(!/callerId/.test(x), 'incoming: no callerId attribute (the caller\'s own number passes through)');
  const y = body(await run('incoming', { ...CTX, AGENT_2: 'not a number', AGENT_3: '', AGENT_4: '+1 808' }, {}));
  ok((y.match(/<Number /g) || []).length === 1 && y.includes(CTX.AGENT_1), 'incoming: a missing or malformed AGENT_n is skipped');
  const z = body(await run('incoming', {}, {}));
  ok(z === '<Response><Redirect method="POST">/after-dial</Redirect></Response>', 'incoming: no agents at all goes straight to /after-dial (voicemail)');
}

// ---------------------------------------------------------------- screen and screen-result
{
  const x = body(await run('screen', CTX, {}));
  ok(x === '<Response><Gather numDigits="1" timeout="6" action="/screen-result"><Say>ECM website call. Press 1 to take it.</Say></Gather><Hangup/></Response>',
    'screen: says the prompt inside <Gather numDigits 1 timeout 6 action /screen-result>, then hangs up that leg on no input');
  ok(body(await run('screen-result', CTX, { Digits: '1' })) === '<Response/>', 'screen-result: 1 returns an empty response (bridges the caller)');
  ok(body(await run('screen-result', CTX, { Digits: '2' })) === '<Response><Hangup/></Response>', 'screen-result: any other digit hangs up that leg');
  ok(body(await run('screen-result', CTX, {})) === '<Response><Hangup/></Response>', 'screen-result: no digit hangs up that leg');
}

// ---------------------------------------------------------------- after-dial
const GREETING = 'Thanks for calling Elite Construction Management. Please leave your name, number and a few words about your project, and we will get back to you within one business day.';
{
  reset();
  const x = body(await run('after-dial', CTX, { CallSid: CALL_SID, From: fakeNumber(9), DialCallStatus: 'completed', DialBridged: 'true' }));
  ok(x === '<Response><Hangup/></Response>' && sent.length === 0, 'after-dial: completed and bridged hangs up, logs nothing');

  reset();
  const y = body(await run('after-dial', CTX, { CallSid: CALL_SID, From: fakeNumber(9), DialCallStatus: 'no-answer', DialBridged: 'false' }));
  const rec = y.match(/<Record ([^>]*)\/>/);
  ok(y.startsWith(`<Response><Say>${GREETING}</Say><Record `) && !!rec, 'after-dial: not answered plays the greeting, then <Record>');
  ok(!!rec && /maxLength="120"/.test(rec[1]) && /playBeep="true"/.test(rec[1]) && /transcribe="true"/.test(rec[1]) && /transcribeCallback="\/voicemail-done\?t=[^"]+"/.test(rec[1]) && /action="\/after-dial\?recorded=1"/.test(rec[1]),
    'after-dial: <Record maxLength 120 playBeep transcribe transcribeCallback /voicemail-done action back to /after-dial?recorded=1>');
  ok(sent.length === 1 && sent[0].url === CTX.LEAD_HOOK_URL, 'after-dial: posts one event to LEAD_HOOK_URL');
  const ev = JSON.parse(sent[0]?.body || '{}');
  ok(ev.event === 'phone_missed' && ev.call_sid === CALL_SID && ev.from === fakeNumber(9) && /Z$/.test(ev.called_at), 'after-dial: the event is phone_missed with call SID, caller number and call time');
  ok(relayStatus[0] === 200, 'after-dial -> relay: signature accepted (200)');
  const fwd = JSON.parse(logged[0] || '{}');
  ok(fwd.source === 'sales-line' && fwd.event === 'phone_missed' && fwd.call_sid === CALL_SID, 'relay -> lead log: forwarded as a sales line lead');

  reset();
  const z = body(await run('after-dial', CTX, { CallSid: CALL_SID, DialCallStatus: 'completed', DialBridged: 'false' }));
  ok(z.includes('<Record ') && sent.length === 1, 'after-dial: completed but not bridged (a voicemail picked up) still counts as missed');

  reset();
  relayDown = true;
  const w = body(await run('after-dial', CTX, { CallSid: CALL_SID, DialCallStatus: 'busy' }));
  ok(w.includes('<Record '), 'after-dial: the caller still gets voicemail when the relay cannot be reached');

  reset();
  const v = body(await run('after-dial', CTX, { CallSid: CALL_SID, recorded: '1', RecordingUrl: 'https://api.twilio.com/x' }));
  ok(v === '<Response><Hangup/></Response>' && sent.length === 0, 'after-dial?recorded=1: hangs up, no second missed event, no replayed greeting');
}

// ---------------------------------------------------------------- voicemail-done
{
  const recSid = 'RE' + randomBytes(16).toString('hex');
  const rec = `https://api.twilio.com/2010-04-01/Accounts/AC${randomBytes(16).toString('hex')}/Recordings/${recSid}`;
  const lookups: string[] = [];
  // Stand-in for the service's own Twilio client (context.getTwilioClient), used for the length.
  const client = (reply: () => Promise<object>) => () => ({ recordings: (sid: string) => ({ fetch: () => { lookups.push(sid); return reply(); } }) });
  const ctxWith = (reply: () => Promise<object>) => ({ ...CTX, getTwilioClient: client(reply) });
  const noUrl = (raw: string) => !/recording_url|api\.twilio\.com/.test(raw);

  reset(); lookups.length = 0;
  const out = await run('voicemail-done', ctxWith(async () => ({ duration: '14' })), { CallSid: CALL_SID, From: fakeNumber(9), t: '2026-12-05T20:15:00.000Z', TranscriptionStatus: 'completed', TranscriptionText: 'Hi, this is a test about an ADU.', RecordingSid: recSid, RecordingUrl: rec });
  const ev = JSON.parse(sent[0]?.body || '{}');
  ok(out === '' && ev.event === 'phone_voicemail' && ev.call_sid === CALL_SID && ev.from === fakeNumber(9) && ev.called_at === '2026-12-05T20:15:00.000Z' && ev.transcript === 'Hi, this is a test about an ADU.',
    'voicemail-done: posts phone_voicemail with caller number, call time and transcript');
  ok(ev.recording_sid === recSid && ev.recording_duration === 14 && lookups.join() === recSid, 'voicemail-done: sends the Recording SID and its length (read from the Recording, since the callback has none)');
  ok(noUrl(sent[0]?.body || ''), 'voicemail-done: never sends a media URL');
  const fwd = JSON.parse(logged[0] || '{}');
  ok(relayStatus[0] === 200 && fwd.recording_sid === recSid && fwd.recording_duration === 14 && fwd.transcript === 'Hi, this is a test about an ADU.' && noUrl(logged[0] || ''),
    'voicemail-done -> relay -> lead log: SID, length and transcript forwarded, no URL');

  reset(); lookups.length = 0;
  await run('voicemail-done', ctxWith(async () => ({ duration: '99' })), { CallSid: CALL_SID, From: fakeNumber(9), TranscriptionStatus: 'completed', TranscriptionText: 'x', RecordingSid: recSid, RecordingDuration: '7' });
  ok(JSON.parse(sent[0]?.body || '{}').recording_duration === 7 && lookups.length === 0, 'voicemail-done: a RecordingDuration in the callback is used as is, with no lookup');

  reset(); lookups.length = 0;
  await run('voicemail-done', ctxWith(async () => { throw new Error('auth'); }), { CallSid: CALL_SID, From: fakeNumber(9), t: 'junk', TranscriptionStatus: 'failed', TranscriptionText: 'ignored', RecordingSid: recSid, RecordingUrl: rec });
  const f = JSON.parse(sent[0]?.body || '{}');
  ok(f.transcript === '' && f.transcription_status === 'failed' && f.recording_sid === recSid && !('recording_duration' in f) && /Z$/.test(f.called_at) && relayStatus[0] === 200,
    'voicemail-done: failed transcription and a failed length lookup still log the SID, with no transcript and no length');
  ok(JSON.parse(logged[0] || '{}').recording_duration === null, 'relay: an unknown length is forwarded as null (the lead log then decides on the transcript alone)');

  reset();
  await run('voicemail-done', CTX, { CallSid: CALL_SID, TranscriptionStatus: 'completed', TranscriptionText: 'x', RecordingSid: 'not-a-sid' });
  const g = JSON.parse(sent[0]?.body || '{}');
  ok(g.recording_sid === '' && !('recording_duration' in g) && relayStatus[0] === 200, 'voicemail-done: a malformed RecordingSid is dropped, no lookup without a client');
}

// ---------------------------------------------------------------- relay: sales line events
{
  const { signBody } = require(join(DIR, 'lead-event.js'));
  const now = Math.floor(Date.now() / 1000);
  const ev = JSON.stringify({ event: 'phone_missed', call_sid: CALL_SID, from: fakeNumber(9), called_at: new Date().toISOString() });
  const call = async (b: string, sig: string, env: Record<string, string> = { LEAD_HOOK_JWS_SECRET: NETLIFY_SECRET, LEAD_HOOK_TWILIO_SECRET: SECRET, LEAD_LOG_URL: 'https://lead-log.invalid/exec?k=t' }) => {
    logged = [];
    const h = makeHandler((k) => env[k], leadLogFetch, () => {});
    return (await h(new Request('https://site.invalid/api/lead-hook', { method: 'POST', headers: { 'x-webhook-signature': sig, 'content-type': 'application/json' }, body: b }))).status;
  };
  const b64url = (x: string) => Buffer.from(x).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const { createHmac, createHash } = await import('node:crypto');
  const jws = (claims: object, secret: string) => {
    const h = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' })); const p = b64url(JSON.stringify(claims));
    return `${h}.${p}.${createHmac('sha256', secret).update(`${h}.${p}`).digest('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`;
  };
  const sha = (s: string) => createHash('sha256').update(s).digest('hex');

  ok(verifySignature(signBody(ev, SECRET, now), SECRET, Buffer.from(ev), now, TWILIO_ISSUER), 'lead-event signBody: verifies with the relay check (iss ecm-twilio)');
  ok(await call(ev, signBody(ev, SECRET, now)) === 200 && logged.length === 1, 'relay: good sales line event is accepted and forwarded');
  ok(await call(ev, signBody(ev, 'wrong-' + SECRET, now)) === 401 && logged.length === 0, 'relay: bad signature (wrong key) is rejected (401), nothing forwarded');
  ok(await call(ev, signBody(ev + ' ', SECRET, now).replace(/.$/, '')) === 401, 'relay: tampered token is rejected (401)');
  ok(await call(ev.replace('phone_missed', 'phone_voicemail'), signBody(ev, SECRET, now)) === 401, 'relay: body changed after signing is rejected (401)');
  ok(await call(ev, signBody(ev, SECRET, now), { LEAD_HOOK_JWS_SECRET: NETLIFY_SECRET, LEAD_LOG_URL: 'https://lead-log.invalid/exec?k=t' }) === 401, 'relay: without LEAD_HOOK_TWILIO_SECRET a sales line event is rejected (401)');
  ok(await call(ev, signBody(ev, SECRET, now - 400)) === 401, 'relay: expired token (replay after 5 minutes) is rejected (401)');
  ok(await call(ev, jws({ iss: TWILIO_ISSUER, sha256: sha(ev) }, SECRET)) === 401, 'relay: sales line token without exp is rejected (401)');
  ok(await call(ev, jws({ iss: TWILIO_ISSUER, sha256: sha(ev), exp: now + 3600 }, SECRET)) === 401, 'relay: sales line token valid for over 10 minutes is rejected (401)');
  ok(await call(ev, jws({ iss: 'netlify', sha256: sha(ev), exp: now + 60 }, SECRET)) === 401, 'relay: the Twilio key cannot sign as Netlify (401)');
  ok(await call(ev, jws({ iss: TWILIO_ISSUER, sha256: sha(ev), exp: now + 60 }, NETLIFY_SECRET)) === 401, 'relay: the Netlify key cannot sign as Twilio (401)');
  const formBody = JSON.stringify({ id: 'abc123def456', form_name: 'estimate', data: { name: 'Test Lead' } });
  ok(await call(formBody, jws({ iss: 'netlify', sha256: sha(formBody) }, NETLIFY_SECRET)) === 200 && logged[0] === formBody, 'relay: Netlify form webhooks still pass, forwarded byte for byte');

  const bad = (o: object) => JSON.stringify({ event: 'phone_missed', call_sid: CALL_SID, from: fakeNumber(9), called_at: new Date().toISOString(), ...o });
  for (const [label, b] of [
    ['unknown event', bad({ event: 'phone_answered' })],
    ['bad call SID', bad({ call_sid: 'CA123' })],
    ['bad caller field', bad({ from: '<script>' })],
    ['bad call time', bad({ called_at: 'yesterday' })],
    ['missed call carrying a transcript', bad({ transcript: 'x' })],
    ['recording URL not on api.twilio.com', bad({ event: 'phone_voicemail', recording_url: 'https://evil.invalid/x' })],
    ['bad Recording SID', bad({ event: 'phone_voicemail', recording_sid: 'RE123' })],
    ['Recording SID that disagrees with the old URL field', bad({ event: 'phone_voicemail', recording_sid: 'RE' + 'a'.repeat(32), recording_url: `https://api.twilio.com/2010-04-01/Accounts/AC${'b'.repeat(32)}/Recordings/RE${'c'.repeat(32)}` })],
    ['negative length', bad({ event: 'phone_voicemail', recording_duration: -1 })],
    ['length as text', bad({ event: 'phone_voicemail', recording_duration: '5' })],
    ['fractional length', bad({ event: 'phone_voicemail', recording_duration: 1.5 })],
    ['length over 10 minutes', bad({ event: 'phone_voicemail', recording_duration: 601 })],
    ['missed call carrying a Recording SID', bad({ recording_sid: 'RE' + 'a'.repeat(32) })],
    ['not JSON', 'not json'],
  ] as const) ok(await call(b, signBody(b, SECRET, now)) === 400, `relay: signed but invalid event (${label}) is rejected (400)`);

  const recSid = 'RE' + 'd'.repeat(32);
  const extra = bad({ event: 'phone_voicemail', transcript: 'hello', recording_sid: recSid, recording_duration: 12, admin: true });
  await call(extra, signBody(extra, SECRET, now));
  const fwd = JSON.parse(logged[0] || '{}');
  ok(fwd.source === 'sales-line' && !('admin' in fwd) && fwd.transcript === 'hello' && fwd.recording_sid === recSid && fwd.recording_duration === 12,
    'relay: forwards only the known fields (Recording SID and length included), marked source sales-line');
  const legacy = bad({ event: 'phone_voicemail', transcript: 'hello', recording_url: `https://api.twilio.com/2010-04-01/Accounts/AC${'e'.repeat(32)}/Recordings/${recSid}` });
  ok(await call(legacy, signBody(legacy, SECRET, now)) === 200 && JSON.parse(logged[0] || '{}').recording_sid === recSid && !/recording_url|api\.twilio\.com/.test(logged[0] || ''),
    'relay: the earlier function version (recording_url) still works; only its RE SID is forwarded, never the URL');
  ok(parsePhoneEvent(Buffer.from(bad({ from: 'Anonymous' })))?.from === 'Anonymous', 'relay: a blocked caller ID ("Anonymous") is accepted');
}

console.log(fails ? `\n${fails} FAILED` : '\nAll passed');
process.exit(fails ? 1 : 0);
