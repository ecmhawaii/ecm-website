// /screen (Protected). Runs on each agent's leg before the caller is connected.
// Pressing 1 goes to /screen-result. No input within 6 seconds hangs up this leg only;
// the caller and the other legs keep ringing.
exports.handler = function (context, event, callback) {
  const twiml = new Twilio.twiml.VoiceResponse();
  const gather = twiml.gather({ numDigits: 1, timeout: 6, action: '/screen-result' });
  gather.say('ECM website call. Press 1 to take it.');
  twiml.hangup();
  return callback(null, twiml);
};
