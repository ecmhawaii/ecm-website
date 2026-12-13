// /voicemail-done (Protected). Twilio's transcribeCallback after a voicemail is transcribed
// (or fails to be). Logs a phone_voicemail event in the lead log with the caller's number, the
// call time (?t= from /after-dial), the transcript, the Recording SID and the recording length.
// - Never sends a media URL: the lead log fetches the audio itself with its own read only key.
// - Twilio's transcribeCallback does not include RecordingDuration, so the length is read from the
//   Recording resource with this service's own Twilio client ("Add my Twilio Credentials" on).
//   If that lookup fails, the event goes without a length and the lead log decides on the
//   transcript alone.
// Returns an empty 200 either way: Twilio does not retry this callback.
const SID_RE = /^RE[0-9a-f]{32}$/;
const LOOKUP_MS = 3000;

/** Recording length in whole seconds, or null when it cannot be known. Never throws. */
async function recordingSeconds(context, event, recordingSid) {
  const given = Number.parseInt(String(event.RecordingDuration ?? ''), 10);
  if (Number.isInteger(given) && given >= 0) return given;
  if (!recordingSid || typeof context.getTwilioClient !== 'function') return null;
  let timer;
  try {
    const rec = await Promise.race([
      context.getTwilioClient().recordings(recordingSid).fetch(),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('timeout')), LOOKUP_MS); }),
    ]);
    const n = Number.parseInt(String(rec && rec.duration), 10);
    return Number.isInteger(n) && n >= 0 ? n : null;
  } catch (err) {
    console.error('voicemail-done: recording length lookup failed');
    return null;
  } finally {
    clearTimeout(timer);
  }
}

exports.handler = async function (context, event, callback) {
  const t = String(event.t || '');
  const calledAt = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/.test(t) ? t : new Date().toISOString();
  const status = String(event.TranscriptionStatus || '');
  const recordingSid = SID_RE.test(String(event.RecordingSid || '')) ? String(event.RecordingSid) : '';
  const seconds = await recordingSeconds(context, event, recordingSid);
  const payload = {
    event: 'phone_voicemail',
    call_sid: String(event.CallSid || ''),
    from: String(event.From || event.Caller || ''),
    called_at: calledAt,
    transcript: status === 'completed' ? String(event.TranscriptionText || '').slice(0, 5000) : '',
    transcription_status: /^[a-z-]{1,20}$/.test(status) ? status : '',
    recording_sid: recordingSid,
  };
  if (seconds !== null) payload.recording_duration = seconds;
  const { postLeadEvent } = require(Runtime.getFunctions()['lead-event'].path);
  await postLeadEvent(context, payload);
  return callback(null, '');
};
