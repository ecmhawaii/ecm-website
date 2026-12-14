// /after-dial (Protected). The <Dial> action: Twilio calls it when the ringing ends.
// - Someone pressed 1 and talked (DialCallStatus completed, DialBridged true): hang up.
// - Otherwise: log a phone_missed event in the lead log, play the greeting and record a
//   voicemail of up to 2 minutes. The transcript goes to /voicemail-done.
// - The <Record> action points back here with ?recorded=1, which only hangs up (without it,
//   Twilio would request this URL again and replay the greeting).
// A lead log failure never stops the caller from leaving a voicemail.
const GREETING = 'Thanks for calling Elite Construction Management. Please leave your name, number and a few words about your project, and we will get back to you within one business day.';

exports.handler = async function (context, event, callback) {
  const twiml = new Twilio.twiml.VoiceResponse();
  if (event.recorded === '1') {
    twiml.hangup();
    return callback(null, twiml);
  }
  if (event.DialCallStatus === 'completed' && String(event.DialBridged) === 'true') {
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
