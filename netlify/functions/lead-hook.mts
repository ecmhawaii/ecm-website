// Lead relay (2026-11-26). Netlify's form webhooks post here instead of straight to the lead log,
// because an Apps Script web app answers every POST with a 302 redirect, which Netlify counts as
// a failure (it disabled the direct webhook after 6 retries). This function answers Netlify with
// a plain status and forwards the submission to the lead log itself.
//
// POST /api/lead-hook
//   405 for any other method. 503 if LEAD_HOOK_JWS_SECRET or LEAD_LOG_URL is not set.
//   413 for a body over 100 KB. 401 (no detail) unless X-Webhook-Signature verifies:
//     a JWS (JWT) signed HS256 with LEAD_HOOK_JWS_SECRET, claim iss "netlify", and claim sha256
//     equal to the hex SHA-256 of the raw request body. All compares are constant time.
//   Then the raw body is forwarded to LEAD_LOG_URL (the Apps Script /exec URL with ?k=) as
//   application/json, following redirects, with a 10 second timeout.
//   200 when the lead log answers ok, duplicate or ignored; 502 otherwise, so Netlify retries
//   (the lead log dedupes by Netlify ID, so a retry never makes a second row).
//
// Sales line events (2026-12-05, twilio/functions): the same check with a second key and issuer.
//   X-Webhook-Signature is an HS256 JWS signed with LEAD_HOOK_TWILIO_SECRET (the value Twilio holds
//   as LEAD_HOOK_SECRET), claim iss "ecm-twilio", claim sha256 of the raw body, and a required exp
//   no more than 10 minutes ahead (replays expire). A separate key, so the Netlify webhook key never
//   leaves Netlify, and a token from one sender can never pass as the other.
//   The body must be a phone_missed, phone_voicemail or phone_answered event (validated field by
//   field, 400 if not). phone_answered (2026-12-22) also carries agent (1 to 4, or null when unknown)
//   and call_duration (whole seconds, or null).
//   The relay forwards a rebuilt JSON object with only the known fields, marked source "sales-line".
//   Recordings travel as recording_sid (RE...) and recording_duration (whole seconds, or null when
//   unknown), never as a media URL (2026-12-13). A recording_url from the earlier function version
//   is read only to take its RE SID, and is never forwarded.
//   Without LEAD_HOOK_TWILIO_SECRET every sales line event is a 401; form webhooks still work.
//
// Secrets: LEAD_HOOK_JWS_SECRET, LEAD_HOOK_TWILIO_SECRET and LEAD_LOG_URL live only in Netlify's
// environment variables.
// Logging: only status codes and timing. Never the body, headers, env values or the lead log URL.
// Signature format: from Netlify's "Payload signature" description as given in the PM brief of
// 2026-11-26. docs.netlify.com could not be opened from the build session; confirm there before
// relying on it (a mismatch shows up as 401s in Netlify's notification log, never as a silent pass).
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

export const MAX_BYTES = 100 * 1024;
export const FORWARD_TIMEOUT_MS = 10_000;
const ACCEPTED = ['ok', 'duplicate', 'ignored'];

type Env = (key: string) => string | undefined;
type Log = (line: string) => void;

const b64url = (buf: Buffer) => buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64url = (s: string) => Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
const sameText = (a: string, b: string) => {
  const x = Buffer.from(a, 'utf8');
  const y = Buffer.from(b, 'utf8');
  return x.length === y.length && timingSafeEqual(x, y);
};

export const TWILIO_ISSUER = 'ecm-twilio';
export const TWILIO_MAX_TTL_S = 600;

/**
 * True only for a well formed HS256 JWS from `issuer` whose sha256 claim matches the body.
 * Form webhooks: issuer "netlify", exp optional. Sales line: issuer "ecm-twilio", exp required.
 */
export function verifySignature(token: string, secret: string, body: Uint8Array, nowSeconds = Math.floor(Date.now() / 1000), issuer = 'netlify'): boolean {
  const parts = token.split('.');
  if (parts.length !== 3 || parts.some((p) => !/^[A-Za-z0-9_-]+$/.test(p))) return false;
  let header: Record<string, unknown>;
  let claims: Record<string, unknown>;
  try {
    header = JSON.parse(fromB64url(parts[0]).toString('utf8'));
    claims = JSON.parse(fromB64url(parts[1]).toString('utf8'));
  } catch {
    return false;
  }
  if (!header || header.alg !== 'HS256' || !claims || typeof claims !== 'object') return false;
  const expected = b64url(createHmac('sha256', secret).update(`${parts[0]}.${parts[1]}`).digest());
  if (!sameText(expected, parts[2])) return false;
  if (claims.iss !== issuer) return false;
  if (typeof claims.sha256 !== 'string') return false;
  const bodyHash = createHash('sha256').update(body).digest('hex');
  if (!sameText(claims.sha256.toLowerCase(), bodyHash)) return false;
  // Not required by the brief; honored if Netlify ever sends it.
  if (typeof claims.exp === 'number' && claims.exp < nowSeconds) return false;
  if (issuer === TWILIO_ISSUER && (typeof claims.exp !== 'number' || claims.exp > nowSeconds + TWILIO_MAX_TTL_S)) return false;
  return true;
}

export type PhoneEvent = {
  source: 'sales-line';
  event: 'phone_missed' | 'phone_voicemail' | 'phone_answered';
  call_sid: string;
  from: string;
  called_at: string;
  transcript: string;
  transcription_status: string;
  recording_sid: string;
  recording_duration: number | null;
  agent?: number | null; // phone_answered only
  call_duration?: number | null; // phone_answered only
};

const RECORDING_SID = /^RE[0-9a-f]{32}$/;
const LEGACY_RECORDING_URL = /^https:\/\/api\.twilio\.com\/2010-04-01\/Accounts\/AC[0-9a-f]{32}\/Recordings\/(RE[0-9a-f]{32})$/;
export const MAX_RECORDING_S = 600;
export const MAX_CALL_S = 86_400;

/** A whole number from min to max, null when absent, or undefined when it is anything else. */
const wholeOrNull = (v: unknown, min: number, max: number): number | null | undefined =>
  v === undefined || v === null ? null : typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : undefined;

/** The sales line event with only known, checked fields, or null if anything is off. */
export function parsePhoneEvent(body: Uint8Array): PhoneEvent | null {
  let raw: Record<string, unknown>;
  try { raw = JSON.parse(new TextDecoder().decode(body)); } catch { return null; }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const str = (k: string) => (typeof raw[k] === 'string' ? (raw[k] as string) : '');
  const event = str('event');
  if (event !== 'phone_missed' && event !== 'phone_voicemail' && event !== 'phone_answered') return null;
  const callSid = str('call_sid');
  if (!/^CA[0-9a-f]{32}$/.test(callSid)) return null;
  // Caller ID as Twilio gives it: E.164, or a word such as "Anonymous" for a blocked number.
  const from = str('from');
  if (from.length > 32 || !/^[+0-9A-Za-z ]*$/.test(from)) return null;
  const calledAt = str('called_at');
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/.test(calledAt) || Number.isNaN(Date.parse(calledAt))) return null;
  const transcript = str('transcript');
  if (transcript.length > 5000) return null;
  const status = str('transcription_status');
  if (status && !/^[a-z-]{1,20}$/.test(status)) return null;
  let recordingSid = str('recording_sid');
  if (recordingSid && !RECORDING_SID.test(recordingSid)) return null;
  const legacyUrl = str('recording_url');
  if (legacyUrl) {
    const m = LEGACY_RECORDING_URL.exec(legacyUrl);
    if (!m || (recordingSid && recordingSid !== m[1])) return null;
    recordingSid = m[1];
  }
  let duration: number | null = null;
  if (raw.recording_duration !== undefined && raw.recording_duration !== null) {
    const d = raw.recording_duration;
    if (typeof d !== 'number' || !Number.isInteger(d) || d < 0 || d > MAX_RECORDING_S) return null;
    duration = d;
  }
  if (event !== 'phone_voicemail' && (transcript || recordingSid || duration !== null)) return null;
  const agent = wholeOrNull(raw.agent, 1, 4);
  const callDuration = wholeOrNull(raw.call_duration, 0, MAX_CALL_S);
  if (agent === undefined || callDuration === undefined) return null;
  if (event !== 'phone_answered' && (agent !== null || callDuration !== null)) return null;
  const answered = event === 'phone_answered' ? { agent, call_duration: callDuration } : {};
  return { source: 'sales-line', event, call_sid: callSid, from, called_at: calledAt, transcript, transcription_status: status, recording_sid: recordingSid, recording_duration: duration, ...answered };
}

export function makeHandler(env: Env, fetchFn: typeof fetch = fetch, log: Log = (l) => console.log(l), now: () => number = Date.now) {
  return async (req: Request): Promise<Response> => {
    const started = now();
    const reply = (status: number, upstream?: number) => {
      log(`lead-hook ${status}${upstream !== undefined ? ` upstream ${upstream}` : ''} ${now() - started}ms`);
      return new Response(null, { status, headers: { 'cache-control': 'no-store' } });
    };

    if (req.method !== 'POST') return reply(405);
    const secret = env('LEAD_HOOK_JWS_SECRET');
    const target = env('LEAD_LOG_URL');
    if (!secret || !target) return reply(503);

    const declared = Number(req.headers.get('content-length') || '0');
    if (declared > MAX_BYTES) return reply(413);
    const body = new Uint8Array(await req.arrayBuffer());
    if (body.byteLength > MAX_BYTES) return reply(413);

    const signature = req.headers.get('x-webhook-signature') || '';
    const nowS = Math.floor(now() / 1000);
    let forward: Uint8Array | string;
    if (signature && verifySignature(signature, secret, body, nowS)) {
      forward = body; // Netlify form webhook, forwarded byte for byte (the lead log dedupes by its ID)
    } else {
      const twilioSecret = env('LEAD_HOOK_TWILIO_SECRET');
      if (!signature || !twilioSecret || !verifySignature(signature, twilioSecret, body, nowS, TWILIO_ISSUER)) return reply(401);
      const phone = parsePhoneEvent(body);
      if (!phone) return reply(400);
      forward = JSON.stringify(phone);
    }

    try {
      const res = await fetchFn(target, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: forward,
        redirect: 'follow',
        signal: AbortSignal.timeout(FORWARD_TIMEOUT_MS),
      });
      const answer = (await res.text()).trim().toLowerCase();
      if (res.ok && ACCEPTED.includes(answer)) return reply(200, res.status);
      return reply(502, res.status);
    } catch {
      return reply(502);
    }
  };
}

declare const Netlify: { env: { get(key: string): string | undefined } } | undefined;
const env: Env = (k) => (typeof Netlify !== 'undefined' ? Netlify.env.get(k) : process.env[k]);

export default makeHandler(env);

export const config = { path: '/api/lead-hook' };
