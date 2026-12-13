# Sales line call routing (Twilio Functions)

Source code only. Nothing in this folder is deployed by the website build or by any Claude session. Ellard pastes the functions into the Twilio console. The Twilio account belongs to Ellard and Bleys.

No phone numbers, keys or tokens belong in this folder. Agent numbers and the key live only in the Functions service's environment variables.

## What it does

1. A call to the sales line rings all four agents, Ellard, Bleys, Diego and Jesse, at the same time (`incoming`).
2. Each phone that picks up hears "ECM website call. Press 1 to take it." (`screen`). A phone whose own voicemail answers never presses 1, so it can never take the call.
3. The first person to press 1 gets the caller (`screen-result`). The other phones stop ringing.
4. If nobody presses 1 within 20 seconds, the caller hears the greeting and can leave a voicemail of up to 2 minutes (`after-dial`).
5. Every missed call goes to the lead log right away as a "Missed call" row, and every lead log teammate gets an email (`after-dial`). From 2026-12-12 that is all four, Ellard, Bleys, Diego and Jesse, once `TEAM_4` is set in the lead log.
6. When the voicemail is transcribed, the same row becomes "Voicemail" with the transcript and the Recording SID, and everyone gets a second email with the voicemail attached as an MP3 they can tap to play (`voicemail-done`, then the lead log).
7. A caller who hangs up at the greeting without a message stays a "Missed call": no usable transcript and a recording under 3 seconds (or no length known) sends no voicemail email.

| File | Path | Visibility |
| --- | --- | --- |
| `functions/incoming.js` | `/incoming` | Protected |
| `functions/screen.js` | `/screen` | Protected |
| `functions/screen-result.js` | `/screen-result` | Protected |
| `functions/after-dial.js` | `/after-dial` | Protected |
| `functions/voicemail-done.js` | `/voicemail-done` | Protected |
| `functions/lead-event.js` | `/lead-event` | Private |

- **Protected:** Twilio checks the request signature, so only Twilio can call these paths.
- **Private:** not reachable by URL. It holds the signing code that `after-dial` and `voicemail-done` share.

`voicemail-done` sends the Recording SID (starts with RE) and the recording length in seconds, never a media URL. Twilio's transcription callback does not include the length, so `voicemail-done` reads it from the Recording with the service's own Twilio client. The lead log then downloads the MP3 itself with a read only key of its own (`ops/lead-log/README.md`, "Update of 2026-12-12").

Events go to the site's lead relay (`/api/lead-hook`). They are signed the same way Netlify signs form webhooks: an HS256 JWS with a SHA-256 of the body. There are three differences:

- **Its own key.** Twilio holds it as `LEAD_HOOK_SECRET`, Netlify as `LEAD_HOOK_TWILIO_SECRET`. The Netlify form key never leaves Netlify.
- **Its own issuer,** `ecm-twilio`.
- **A 5 minute expiry,** so a captured request cannot be replayed later.

## Console steps for Ellard

Do these in order. Menu names are from Twilio's console as of late 2026 and may be worded a little differently.

### Twilio

1. Phone Numbers > Manage > Buy a number: Country United States, Number contains `808`, Capabilities Voice, then Buy.
2. Functions and Assets > Services > Create Service, named `ecm-sales-line`.
3. In the service, Settings > Dependencies: Node.js 18 or newer (the functions use the built-in `fetch`).
4. Add > Add Function, path `/incoming`, paste `functions/incoming.js`, Save.
5. Add > Add Function, path `/screen`, paste `functions/screen.js`, Save.
6. Add > Add Function, path `/screen-result`, paste `functions/screen-result.js`, Save.
7. Add > Add Function, path `/after-dial`, paste `functions/after-dial.js`, Save.
8. Add > Add Function, path `/voicemail-done`, paste `functions/voicemail-done.js`, Save.
9. Add > Add Function, path `/lead-event`, paste `functions/lead-event.js`, Save.
10. Set the visibility of `/incoming`, `/screen`, `/screen-result`, `/after-dial` and `/voicemail-done` to Protected.
11. Set the visibility of `/lead-event` to Private.
12. Settings > Environment Variables: add `AGENT_1`, `AGENT_2`, `AGENT_3` and `AGENT_4`, one cell number each (Ellard, Bleys, Diego, Jesse), written as +1 and the ten digits with no spaces.
13. Settings > Environment Variables: add `LEAD_HOOK_URL`. Before launch, use `https://deploy-preview-2--ecmhawaii.netlify.app/api/lead-hook`. At launch, change it to `https://www.ecmhawaii.com/api/lead-hook`. It must not redirect, so use the www address exactly.
14. Settings > Environment Variables: add `LEAD_HOOK_SECRET`, copied from Bitwarden. Never paste it into a chat, email or this repo.
15. Settings > Environment Variables: keep "Add my Twilio Credentials (ACCOUNT_SID) and (AUTH_TOKEN) to ENV" ticked (it is on by default). `voicemail-done` needs it to read each voicemail's length.
16. Click Deploy All.
17. Phone Numbers > Manage > Active numbers > the new number > Voice Configuration > "A call comes in": Function, service `ecm-sales-line`, path `/incoming`. Save.

### Netlify and the lead log

18. In Bitwarden, create the key first: a new long random string (40 or more letters and numbers). This is the value for step 14 and step 19.
19. Netlify > Site configuration > Environment variables: add `LEAD_HOOK_TWILIO_SECRET`, marked secret, with the step 18 value for all deploy contexts. Then trigger a new deploy.
20. Lead log: paste the new `ops/lead-log/Code.gs` and redeploy it, following "Updating the deployed code" in `ops/lead-log/README.md`.
21. Lead log: in Script Properties, add `TEAM_3_NAME` and `TEAM_3_EMAIL` for Diego and `TEAM_4_NAME` and `TEAM_4_EMAIL` for Jesse.
22. Lead log: create the read only recordings key and add `TWILIO_ACCOUNT_SID`, `TWILIO_KEY_SID` and `TWILIO_KEY_SECRET`, following "Update of 2026-12-12" in `ops/lead-log/README.md`.
23. Put the sales line number on the site: a Claude session sets `PHONE` in `src/content/site.ts` on a branch, and Ellard merges the pull request.

### Update of 2026-12-12 (for the service already deployed)

1. In the `ecm-sales-line` service, open `/voicemail-done`, replace its code with `functions/voicemail-done.js`, and Save.
2. Settings > Environment Variables: check that "Add my Twilio Credentials (ACCOUNT_SID) and (AUTH_TOKEN) to ENV" is ticked.
3. Click Deploy All.
4. Do the lead log steps in `ops/lead-log/README.md`, "Update of 2026-12-12".
5. Until step 1 is done, the relay still accepts the old `/voicemail-done`. It takes only the Recording SID from it, but the old version sends no length, so a voicemail whose transcription fails is treated as a hang up.

## Test plan

Use a fifth phone that is not one of the four agent phones.

1. Call the sales line from the fifth phone. All four agent phones ring at once, showing the caller's number.
2. Answer on one agent phone. You hear "ECM website call. Press 1 to take it." Press 1. You are connected, and the other three phones stop ringing.
3. Hang up. No lead log row is added for an answered call.
4. Call again from the fifth phone and let all four agent phones ring out (answer none, press nothing).
5. After about 20 seconds, the caller hears the greeting and a beep. Leave a short test message and hang up.
6. Lead log: a new row right away, Lead type "Missed call", Form `sales-line`, Source page "Sales line", Phone showing the fifth phone's number.
7. Email: each lead log teammate (Ellard, Bleys, Diego and Jesse) gets "Missed call: (the caller's number)" with their own Claim link.
8. Within a few minutes, the same row changes to "Voicemail", and its Details show the transcript and the Recording SID.
9. Email: each teammate gets "Voicemail: (the caller's number)" with the transcript and `voicemail-YYYY-MM-DD-HHMM.mp3` attached. Tap it on a phone and it plays. If the email instead says "Audio could not be attached", check the lead log's Twilio key properties.
10. Silent hang up: call again, let it ring out, and hang up at the beep without speaking. The row stays "Missed call" and no voicemail email arrives.
11. Voicemail check: call again and let one agent phone's own voicemail pick up. It should not take the call. The other phones keep ringing, and the caller still reaches the ECM greeting.
12. Unverified: hang up from the fifth phone while it is still ringing. Note whether a "Missed call" row appears. Twilio may not run `/after-dial` when the caller hangs up first. If no row appears and that matters, ask for a call status callback to be added.
13. Clean up: delete the test rows from the lead log.

Twilio's Functions logs show only short status lines. The functions never log caller numbers, transcripts, URLs or keys.

## Costs and data, from Twilio's docs (read 2026-12-04 and 2026-12-13)

- **Transcription:** `<Record transcribe="true">` is a paid feature. It works on recordings up to 2 minutes, which is why voicemails stop at 2 minutes.
- **Calls:** each call bills the inbound leg plus one outbound leg for each phone that rings.
- **Recordings:** kept in the Twilio account until someone deletes them.
- **Recording links:** Twilio's Recording page now says it "enforces HTTP Basic Authentication for all media URLs", so a recording link cannot be opened in a browser. No email or lead log cell carries one. Nobody should type the Auth Token or a key secret into a browser.
- **Voicemail audio:** the lead log downloads each voicemail as an MP3 (32 kbps, so a 2 minute message is about 0.5 MB) with a Restricted API key that has only `/twilio/voice/recordings/read`, and attaches it to the voicemail email. The emails then hold a copy of the audio outside Twilio, in each teammate's mailbox.
- **Privacy policy:** it says that calls to the sales line run through Twilio, that missed callers' numbers are logged, and that voicemails are recorded and transcribed.

## Tests

`npm run test:twilio` checks each function's TwiML, the relay's handling of both events (including bad signatures and the Recording SID and length), and the lead log's voicemail handling (`tests/lead-log.test.mts`: four teammates, the MP3 attachment, the fallback line, silent hang ups). It uses fake numbers made at run time and throwaway keys. To build the TwiML with Twilio's real helper library instead of the built-in stand-in, set `TWILIO_LIB` to the path of an installed `twilio` package.
