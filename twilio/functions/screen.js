// /screen (Protected). Runs on each agent's leg before the caller is connected.
// Pressing 1 goes to /screen-result. No input within 6 seconds hangs up this leg only;
// the caller and the other legs keep ringing.
// The message reads out the caller's number, which /incoming passes as ?caller_id=, because our
// phones show the sales line. (From on this leg is the sales line, so it is never read out.)
function spokenCaller(callerId) {
  const m = /^\+1(\d{3})(\d{3})(\d{4})$/.exec(callerId);
  // Digits one by one with a pause between groups: "8 0 8, 5 5 5, ..."
  return m ? m.slice(1).map((g) => g.split('').join(' ')).join(', ') : 'a blocked or international number';
}

exports.handler = function (context, event, callback) {
  const twiml = new Twilio.twiml.VoiceResponse();
  const gather = twiml.gather({ numDigits: 1, timeout: 6, action: '/screen-result' });
  // No caller_id at all: an older /incoming is still deployed, so say nothing about the number.
  const caller = event.caller_id === undefined ? '' : ` from ${spokenCaller(String(event.caller_id))}`;
  gather.say(`ECM website call${caller}. Press 1 to take it.`);
  twiml.hangup();
  return callback(null, twiml);
};
