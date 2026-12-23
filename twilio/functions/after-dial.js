// /after-dial (Protected). The <Dial> action: Twilio calls it when the ringing ends.
// - Someone pressed 1 and talked (DialCallStatus completed, DialBridged true): log a phone_answered
//   event (who answered, how long, when), then hang up. The call is already over by then.
//   Twilio does not say which phone took the call, only its leg SID (DialCallSid), so whoAnswered
//   looks the leg up with LOOKUP_KEY_SID and LOOKUP_KEY_SECRET, a Restricted API key that can only
//   read calls. If that fails, the call is still logged, with nobody named.
// - Otherwise: log a phone_missed event in the lead log, play the greeting and record a
//   voicemail of up to 2 minutes. The transcript goes to /voicemail-done.
// - The <Record> action points back here with ?recorded=1, which only hangs up (without it,
//   Twilio would request this URL again and replay the greeting).
// A lead log failure never stops the caller from leaving a voicemail.
const AGENT_KEYS = ['AGENT_1', 'AGENT_2', 'AGENT_3', 'AGENT_4'];
const GREETING = 'Thanks for calling Elite Construction Management. Please leave your name, number and a few words about your project, and we will get back to you within one business day.';

/** 1 to 4 (the AGENT_n whose phone took the call), or null. Waits at most 3 seconds; never throws. */
async function whoAnswered(context, event) {
  const account = String(event.AccountSid || '');
  const leg = String(event.DialCallSid || '');
  const key = String(context.LOOKUP_KEY_SID || '');
  const secret = String(context.LOOKUP_KEY_SECRET || '');
  if (!/^AC[0-9a-f]{32}$/.test(account) || !/^CA[0-9a-f]{32}$/.test(leg) || !/^SK[0-9a-f]{32}$/.test(key) || !secret) {
    console.error('after-dial: cannot look up who answered (LOOKUP_KEY_SID or LOOKUP_KEY_SECRET missing or malformed)');
    return null;
  }
  try {
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${account}/Calls/${leg}.json`, {
      headers: { authorization: 'Basic ' + Buffer.from(`${key}:${secret}`).toString('base64') },
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) {
      console.error(`after-dial: who answered lookup ${res.status}`);
      return null;
    }
    const to = String((await res.json()).to || '');
    const i = AGENT_KEYS.findIndex((k) => to && String(context[k] || '').trim() === to);
    return i === -1 ? null : i + 1;
  } catch (err) {
    console.error('after-dial: who answered lookup failed');
    return null;
  }
}

exports.handler = async function (context, event, callback) {
  const twiml = new Twilio.twiml.VoiceResponse();
  if (event.recorded === '1') {
    twiml.hangup();
    return callback(null, twiml);
  }
  if (event.DialCallStatus === 'completed' && String(event.DialBridged) === 'true') {
    const given = String(event.DialCallDuration ?? '');
    const seconds = /^\d{1,5}$/.test(given) ? Number(given) : null;
    const endedAt = Date.now(); // this runs when the call ends, so the start is worked back from here
    const { postLeadEvent } = require(Runtime.getFunctions()['lead-event'].path);
    await postLeadEvent(context, {
      event: 'phone_answered',
      call_sid: String(event.CallSid || ''),
      from: String(event.From || ''),
      called_at: new Date(endedAt - (seconds || 0) * 1000).toISOString(),
      agent: await whoAnswered(context, event),
      call_duration: seconds,
    });
    twiml.hangup();
    return callback(null, twiml);
  }
  const calledAt = new Date().toISOString();
  const { postLeadEvent } = require(Runtime.getFunctions()['lead-event'].path);
  await postLeadEvent(context, {
    event: 'phone_missed',
    call_sid: String(event.CallSid || ''),
    from: String(event.From || ''),
    called_at: calledAt,
  });
  twiml.say(GREETING);
  twiml.record({
    maxLength: 120,
    playBeep: true,
    transcribe: true,
    transcribeCallback: `/voicemail-done?t=${encodeURIComponent(calledAt)}`,
    action: '/after-dial?recorded=1',
  });
  return callback(null, twiml);
};
