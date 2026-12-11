# Sales line call routing (Twilio Functions)

Source code only. Nothing in this folder is deployed by the website build or by any Claude session. Ellard pastes the functions into the Twilio console. The Twilio account belongs to Ellard and Bleys.

No phone numbers, keys or tokens belong in this folder. Agent numbers and the key live only in the Functions service's environment variables.

## What it does

1. A call to the sales line rings all four agents, Ellard, Bleys, Diego and Jesse, at the same time (`incoming`).
2. Each phone that picks up hears "ECM website call. Press 1 to take it." (`screen`). A phone whose own voicemail answers never presses 1, so it can never take the call.
3. The first person to press 1 gets the caller (`screen-result`). The other phones stop ringing.
4. If nobody presses 1 within 20 seconds, the caller hears the greeting and can leave a voicemail of up to 2 minutes (`after-dial`).
5. Every missed call goes to the lead log right away as a "Missed call" row, and Ellard, Bleys and Diego each get an email (`after-dial`). Lead log emails do not go to Jesse.
6. When the voicemail is transcribed, the same row becomes "Voicemail" with the transcript and recording link, and Ellard, Bleys and Diego each get a second email (`voicemail-done`).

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
15. Click Deploy All.
16. Phone Numbers > Manage > Active numbers > the new number > Voice Configuration > "A call comes in": Function, service `ecm-sales-line`, path `/incoming`. Save.

### Netlify and the lead log

17. In Bitwarden, create the key first: a new long random string (40 or more letters and numbers). This is the value for step 14 and step 18.
18. Netlify > Site configuration > Environment variables: add `LEAD_HOOK_TWILIO_SECRET`, marked secret, with the step 17 value for all deploy contexts. Then trigger a new deploy.
19. Lead log: paste the new `ops/lead-log/Code.gs` and redeploy it, following "Updating the deployed code" in `ops/lead-log/README.md`.
20. Lead log: in Script Properties, add `TEAM_3_NAME` and `TEAM_3_EMAIL` for Diego.
21. Put the sales line number on the site: a Claude session sets `PHONE` in `src/content/site.ts` on a branch, and Ellard merges the pull request.

## Test plan

Use a fifth phone that is not one of the four agent phones.

1. Call the sales line from the fifth phone. All four agent phones ring at once, showing the caller's number.
2. Answer on one agent phone. You hear "ECM website call. Press 1 to take it." Press 1. You are connected, and the other three phones stop ringing.
3. Hang up. No lead log row is added for an answered call.
4. Call again from the fifth phone and let all four agent phones ring out (answer none, press nothing).
5. After about 20 seconds, the caller hears the greeting and a beep. Leave a short test message and hang up.
6. Lead log: a new row right away, Lead type "Missed call", Form `sales-line`, Source page "Sales line", Phone showing the fifth phone's number.
7. Email: Ellard, Bleys and Diego each get "Missed call: (the caller's number)" with their own Claim link.
8. Within a few minutes, the same row changes to "Voicemail", and its Details show the transcript and a recording link.
9. Email: Ellard, Bleys and Diego get "Voicemail: (the caller's number)" with the transcript and a "listen" link.
10. Voicemail check: call again and let one agent phone's own voicemail pick up. It should not take the call. The other phones keep ringing, and the caller still reaches the ECM greeting.
11. Unverified: hang up from the fifth phone while it is still ringing. Note whether a "Missed call" row appears. Twilio may not run `/after-dial` when the caller hangs up first. If no row appears and that matters, ask for a call status callback to be added.
12. Clean up: delete the test rows from the lead log.

Twilio's Functions logs show only short status lines. The functions never log caller numbers, transcripts, URLs or keys.

## Costs and data, from Twilio's docs (read 2026-12-04)

- **Transcription:** `<Record transcribe="true">` is a paid feature. It works on recordings up to 2 minutes, which is why voicemails stop at 2 minutes.
- **Calls:** each call bills the inbound leg plus one outbound leg for each phone that rings.
- **Recordings:** kept in the Twilio account until someone deletes them.
- **Recording links:** they open without a Twilio login unless "HTTP Basic Authentication for media" is turned on in Twilio's Voice settings. Turning it on is safer: then only someone signed in to Twilio can play them.
- **Privacy policy:** it says that calls to the sales line run through Twilio, that missed callers' numbers are logged, and that voicemails are recorded and transcribed.

## Tests

`npm run test:twilio` checks each function's TwiML and the relay's handling of both events, including bad signatures. It uses fake numbers made at run time and throwaway keys. To build the TwiML with Twilio's real helper library instead of the built-in stand-in, set `TWILIO_LIB` to the path of an installed `twilio` package.
