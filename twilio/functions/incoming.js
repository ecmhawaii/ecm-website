// /incoming (Protected). The sales line number's "A call comes in" points here.
// Rings all four agents (Ellard, Bleys, Diego, Jesse) at once. Each leg first runs /screen, so a
// phone that sends the call to its own voicemail can never "answer": only a person pressing 1
// bridges the caller.
// Agents come from the service's environment variables AGENT_1 to AGENT_4 (+1 and ten digits,
// no spaces). An empty or malformed variable is skipped.
// No phone numbers live in this code. Caller ID: our phones show the sales line number the caller
// dialed (To), saved in our contacts as ECM Sales. The caller's own number goes to /screen, which
// reads it out, and /after-dial puts it in the lead log. If To is not a US number, no callerId is
// set and the caller's number passes through as before.
const AGENT_KEYS = ['AGENT_1', 'AGENT_2', 'AGENT_3', 'AGENT_4'];
const E164_US = /^\+1\d{10}$/;

exports.handler = function (context, event, callback) {
  const twiml = new Twilio.twiml.VoiceResponse();
  const agents = AGENT_KEYS.map((k) => String(context[k] || '').trim()).filter((n) => E164_US.test(n));
  if (!agents.length) {
    // Nobody to ring (variables missing or malformed): straight to the voicemail greeting.
    console.error('incoming: no valid AGENT_n variables');
    twiml.redirect({ method: 'POST' }, '/after-dial');
    return callback(null, twiml);
  }
  const attrs = { timeout: 20, answerOnBridge: true, action: '/after-dial' };
  const salesLine = String(event.To || '');
  if (E164_US.test(salesLine)) attrs.callerId = salesLine;
  const dial = twiml.dial(attrs);
  const url = `/screen?caller_id=${encodeURIComponent(String(event.From || ''))}`;
  for (const n of agents) dial.number({ url }, n);
  return callback(null, twiml);
};
