# Going live: the outside accounts

Everything in Medify runs and is tested on the local stack (`docs/dev/local-backend.md`). Five things need an outside account before real people can use it: Supabase Cloud, Semaphore (SMS), Firebase (push), EAS (builds) and the Google Play Store. This page lists, for each one, what to create, which settings to fill and what code is still to be written. It contains no keys and no real numbers; keep it that way.

Where a setting is marked *(new)*, the name is the one proposed here; it is added to `server/src/config/env.js` and `server/.env.example` together with the driver that reads it.

Never put a secret in the repository, in `app.json`, in `eas.json` or in any `EXPO_PUBLIC_` value: those are bundled into the app and readable by anyone who has it.

---

## 1. Supabase Cloud (the database, sign-in and realtime)

**Create**

- A Supabase project in the Singapore region (closest to the Philippines). Note its URL, its anon (publishable) key and its service-role key.
- Phone sign-in: Authentication → Providers → Phone. Turn the phone provider on; it still has to be enabled even though Medify, not a provider, sends the texts.
- The verification codes (sign-up, a new number, a password reset) are texted by Medify's own server through Semaphore, as the paper says (p. 96 Table 4). The hosted service has no Semaphore provider, so it uses its "Send SMS" hook instead: when it needs to text a code, it makes the code and calls our server, which texts it. Set it up in Authentication → Hooks → Send SMS:
  - type **HTTPS**, URL `https://<API_DOMAIN>/hooks/send-sms` (the server's address, see `deploy/Caddyfile`);
  - press "Generate secret" and copy the secret (it starts with `v1,whsec_`) into the server's `SEND_SMS_HOOK_SECRET` (table below). It is a password: it goes in those two places only.
  - Turn the hook on only once the server runs with that secret and `SMS_DRIVER=semaphore` (its start-up line then says "send-SMS hook on at /hooks/send-sms"). Before that, no code can be sent and nobody can sign up.
  - Codes go through Semaphore's code route (2 credits per text), whatever `SEMAPHORE_ROUTE` says. The text reads: "Medify: your code is 123456. Do not share it with anyone. Medify staff will never ask for it."

**Fill**

| Where | Setting | Value |
|---|---|---|
| The app's build environment (EAS environment variables, see section 4) | `EXPO_PUBLIC_SUPABASE_URL` | the project URL |
| | `EXPO_PUBLIC_SUPABASE_ANON_KEY` | the anon key only |
| | `EXPO_PUBLIC_DATA_SOURCE` | `supabase` |
| The server's environment | `SUPABASE_URL` | the project URL |
| | `SUPABASE_SERVICE_ROLE_KEY` | the service-role key (server only, never in the app) |
| | `SEND_SMS_HOOK_SECRET` | the hook secret from "Generate secret" (server only). To change it, put the new one after the old one with a space between, switch the hook to the new one, then remove the old one |

**Do**

1. `npx supabase link --project-ref <ref>`, then `npx supabase db push` to apply every migration in `supabase/migrations/` in order.
2. Run the verification files in `supabase/tests/` against a copy of the project (they create and remove test rows), never against the live one with real people's data.
3. Do **not** load `supabase/seed.sql`: it creates the demo accounts with a shared password.
4. Check that `[auth.sms.test_otp]` and the dummy `[auth.sms.twilio]` block in `supabase/config.toml` are local only: they must not be copied into the hosted project's settings. The test numbers answer with a fixed code and never reach the hook, so a test number left in the hosted project would let anyone sign up as it without a phone.
5. Turn on point-in-time recovery or daily backups.

---

## 2. Semaphore (text messages)

Texts carry the due-dose prompts (FR-27), the companion alerts and escalations (FR-32, FR-33), the "has now confirmed" follow-ups (FR-30c), the pairing notices (FR-06) and the warning 30 days before a deactivated account is erased (FR-05a).

**Create**

- A Semaphore account, an API key, and a registered sender name (for example `Medify`). Sender names need approval; apply early.
- Credit for the expected volume: about 180 prompt texts a month per person with six doses a day, plus alerts.

**Fill (server environment)**

| Setting | Value |
|---|---|
| `SMS_DRIVER` | `semaphore` |
| `SEMAPHORE_API_KEY` | the API key. Without it the server refuses to start and names only this setting |
| `SEMAPHORE_SENDER_NAME` | the approved sender name, 1 to 11 letters, digits or spaces. Leave it empty to use the account's default sender name |
| `SEMAPHORE_ROUTE` | `regular` (the default, 1 credit per 160 characters) or `priority` (skips Semaphore's queue, 2 credits per 160 characters) |

**What is built**

The Semaphore driver is `server/src/transport/semaphoreGateway.js`; it reads Semaphore's answer in `semaphoreAnswer.js`. It is tested against Semaphore's documented answers with a stand-in for the network, so it has never talked to the real Semaphore yet.

- **When a text counts as sent.** Semaphore answers with one entry per number. The text is `accepted` only when that entry has a message id and the status `Queued`, `Pending` or `Sent`: all three mean Semaphore has taken it. `Failed` or `Refunded` mean it was refused: the text is recorded "not accepted", and that is final. This matters because an accepted FR-05a warning is what allows an account to be erased a month later, and an accepted alert text is what allows its follow-up.
- **Anything else is an error, never "accepted".** Semaphore does not document its error answers. So any answer that is not the documented list (another HTTP status, a page that is not JSON, an empty list, a status we do not know) is an error. An error is tried again once a minute, up to five times, and then recorded `failed`. A 401 or 403 answer is reported as "check SEMAPHORE_API_KEY". Error messages give the HTTP status and, at most, the names of the fields in the answer, never their values.
- **A short pause after a fault.** After a timeout (10 seconds), a network failure or a server error, the driver stops calling Semaphore for 30 seconds; after a "too many requests" answer, for as long as Semaphore asks (1 to 60 seconds). Texts that fall due in the pause are recorded as errors and tried again a minute later, like any other fault. The pause stops one slow Semaphore from holding up the server's minute-by-minute checks. Message texts and sign-in codes pause separately.
- **Numbers.** Only Philippine mobile numbers are sent (Semaphore gets them as `639…`). Any other number, and any text that begins with the word "TEST" (Semaphore silently drops those), is recorded "not accepted" without calling Semaphore.
- **Which route.** `SEMAPHORE_ROUTE=regular` is enough for NFR-06 and NFR-09 (a prompt or alert handed over within 60 seconds): the time is measured when Semaphore answers, and it answers at once even when its queue is long. If texts reach phones too late in practice, set `priority`; it doubles the cost.
- The key is only ever sent in the body of the request to Semaphore: never in a web address, an error message or a log line. Log lines show only the last four digits of a number.

**First live test** (before real participants, with a team member's phone)

1. Send one dose prompt: give a test account on the team member's number a medicine due a few minutes from now. Within a minute of that time the prompt text must arrive, and `v_sms_timing` must show the `due_prompt` row `accepted` with `seconds_to_hand_off` under 60.
2. Send one code: sign up a new account on that number in the app and check that the code arrives.
3. Start the server once with a deliberately wrong `SEMAPHORE_API_KEY` and let one text fall due. It must be recorded as an error (and, after five tries, `failed`), never `accepted`.
4. Write down what Semaphore really answered in each case (the HTTP status and the shape of the answer, never the key), and add it to this page. These are the answers Semaphore does not document; if one of them should be read differently, the driver is changed and tested against it before going on.

**Delete**

- `SMS_LOG_COUNTS_AS_SENT`: remove it from the server's environment, and remove the setting itself (`server/src/config/env.js`, `server/.env.example`, the log driver's `countsAsSent`) once the Semaphore driver is live. Set to `true` where real people's accounts live, it would let accounts be erased without a warning ever reaching them.

---

## 3. Firebase (push notifications)

Dose reminders already work without Firebase: the phone schedules them itself. Firebase adds remote push for companion alerts on a companion's phone.

**Why this is not built yet (iteration 17).** The server's push sender (`server/src/transport/pushTransport.js`) still only logs. The reason is that there is nothing to send to: the app does not register a device yet (`devices.fcm_token` is never written). Registering needs `google-services.json` from the Firebase project and a development build, because Expo Go cannot receive remote push. Whether the app uses its own Firebase token or the Expo push service also depends on the EAS and Firebase accounts. A sender built before then could only be tested against itself. Until push exists, a companion still gets every alert in the app and, with Semaphore on, by text message; on a locked phone the text is what reaches them.

**Create**

- A Firebase project with an Android app whose package name is `com.medify.app`.
- A service account with the Firebase Cloud Messaging role; download its JSON key file. Keep the file outside the repository.
- `google-services.json` for the Android app.

**Fill**

| Where | Setting | Value |
|---|---|---|
| Server environment | `PUSH_DRIVER` | `fcm` |
| | `GOOGLE_APPLICATION_CREDENTIALS` *(new)* | the path to the service account JSON file on the server |
| `app.json` | `android.googleServicesFile` | the path to `google-services.json` (upload it as an EAS file secret rather than committing it) |
| `app.json` | the `expo-notifications` plugin's `enableRemoteNotifications` | `true` |

**Write**

- `createFcmTransport` in `server/src/transport/pushTransport.js` (it throws today). It sends `{ tokens, payload }` and returns `{ delivered, failed }`, counting a token as delivered only when FCM returned a message id for it, and reporting tokens FCM says are no longer registered so they can be removed.
- Device token registration in the app (a development build is needed; Expo Go cannot receive remote push).

---

## 4. EAS (building the app)

`eas.json` is in the repository with three profiles and no account details:

| Profile | What it builds |
|---|---|
| `development` | a development client for testing on a phone (Android APK, internal distribution) |
| `preview` | a release-like APK to install on testers' phones (internal distribution) |
| `production` | the Play Store app bundle; the version code goes up by one on every build |

Version numbers are kept by EAS (`cli.appVersionSource: remote`).

Every profile includes the speech package `expo-speech-recognition` (pinned to 58.0.1 in `package.json`, iteration 18) and its `app.json` plugin, which adds the `RECORD_AUDIO` permission. Nothing extra is needed in `eas.json` for it. Voice works only in these builds, not in Expo Go.

**Create**

- An Expo account and an organisation for Medify.

**Do**

1. `npx eas-cli@latest login`, then `npx eas-cli@latest init`. This writes the project id into `app.json` (`extra.eas.projectId`) and links the project; commit that change.
2. Before the first `development` build: `npx expo install expo-dev-client`. The `development` profile has `developmentClient: true`, and that needs `expo-dev-client` in the project. It is not installed yet (iteration 18, sign-off 5). Until then, test on a phone with a local debug build instead (`npx expo run:android --device`, no account; see "Voice on the Android phone" in `docs/dev/local-backend.md`).
3. Set the app's public settings as EAS environment variables for the `preview` and `production` environments: `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`, `EXPO_PUBLIC_DATA_SOURCE=supabase`. Never the service-role key.
4. Let EAS create and keep the Android signing key on the first build. Download a backup of it and store it safely; losing it means a new Play Store listing.
5. `npx eas-cli@latest build --profile preview --platform android` and run the full test checklist (`docs/plans/test-checklist.md`) on the APK, including section 14 ("Needs a real build").

---

## 5. Google Play Store

**Create**

- A Google Play Console developer account.
- The app listing for `com.medify.app`: name, description, screenshots, the privacy policy URL, and the content rating questionnaire.
- The Data safety form: Medify stores a phone number, a name, medicines and dose records; it sends texts and notifications; nothing is sold or shared for advertising.
- The microphone (iteration 18): the app asks for `RECORD_AUDIO` only when someone presses "Say a medicine" a second time, and listens only until one medicine name is heard. Medify itself does not store or send the sound or the text; the phone's own speech service turns the sound into text (on the phone when an English model is installed, otherwise usually Google's service). Describe this in the privacy policy and answer the form's "Audio" questions to match it; if Play asks, the spoken words are processed only for this moment and not kept.

**Do**

1. `npx eas-cli@latest build --profile production --platform android`.
2. Upload the first app bundle by hand to the internal testing track (Play requires the first upload to be manual).
3. Later builds: `npx eas-cli@latest submit --platform android`, with a Play service account key stored in EAS, never in the repository.
4. Move from internal testing to closed testing to production.

---

## Before the switch

- [ ] Hosted database has every migration and passes the verification files on a copy.
- [ ] Server runs with `SMS_DRIVER=semaphore`, without `SMS_LOG_COUNTS_AS_SENT`, and its start-up line says texts are sent.
- [ ] A test text to a team member's phone shows `accepted` in `v_sms_timing` with `seconds_to_hand_off` under 60.
- [ ] The first live test in section 2 is done and Semaphore's real answers are written down on this page.
- [ ] The send-SMS hook is on: the server's start-up line says "send-SMS hook on at /hooks/send-sms", and a sign-up code reaches a team member's phone.
- [ ] A request to `https://<API_DOMAIN>/hooks/send-sms` without a valid signature is refused with 401, for example this unsigned one: `curl -i -X POST https://<API_DOMAIN>/hooks/send-sms -H "content-type: application/json" -d "{}"`. No text is sent.
- [ ] No test number (`test_otp`) is set in the hosted project's phone settings.
- [ ] The app build has no service-role key and no demo data source (`EXPO_PUBLIC_DATA_SOURCE=supabase`).
- [ ] The test checklist passes on a `preview` build.
- [ ] Before the first testing session, finished text records are kept for 365 days (`update system_timing set sms_ledger_days = 365;`, see `study-extract.md`).
