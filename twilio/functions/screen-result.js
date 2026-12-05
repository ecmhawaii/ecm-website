// /screen-result (Protected). The agent's key press from /screen.
// 1: an empty response ends the screening, so Twilio bridges the caller to this agent and
// cancels the other legs. Anything else: hang up this leg only.
exports.handler = function (context, event, callback) {
  const twiml = new Twilio.twiml.VoiceResponse();
  if (String(event.Digits || '') !== '1') twiml.hangup();
  return callback(null, twiml);
};
