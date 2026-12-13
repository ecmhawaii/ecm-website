// /voicemail-done (Protected). Twilio's transcribeCallback after a voicemail is transcribed
// (or fails to be). Logs a phone_voicemail event in the lead log with the caller's number, the
// call time (?t= from /after-dial), the transcript and the Recording SID.
// - Never sends a media URL: the lead log fetches the audio itself with its own read only key.
// - Needs no Twilio credentials. The recording length goes only if Twilio put RecordingDuration
//   on this request; its transcribeCallback normally does not, so the lead log looks it up itself.
// Returns an empty 200 either way: Twilio does not retry this callback.
const SID_RE = /^RE[0-9a-f]{32}$/;

exports.handler = async function (context, event, callback) {
  const t = String(event.t || '');
  const calledAt = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/.test(t) ? t : new Date().toISOString();
  const status = String(event.TranscriptionStatus || '');
  const payload = {
    event: 'phone_voicemail',
    call_sid: String(event.CallSid || ''),
    from: String(event.From || event.Caller || ''),
    called_at: calledAt,
    transcript: status === 'completed' ? String(event.TranscriptionText || '').slice(0, 5000) : '',
    transcription_status: /^[a-z-]{1,20}$/.test(status) ? status : '',
    recording_sid: SID_RE.test(String(event.RecordingSid || '')) ? String(event.RecordingSid) : '',
  };
  const given = String(event.RecordingDuration ?? '');
  if (/^\d{1,4}$/.test(given)) payload.recording_duration = Number(given);
  const { postLeadEvent } = require(Runtime.getFunctions()['lead-event'].path);
  await postLeadEvent(context, payload);
  return callback(null, '');
};
