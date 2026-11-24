# Going live: the outside accounts

Everything in Medify runs and is tested on the local stack (`docs/dev/local-backend.md`). Five things need an outside account before real people can use it: Supabase Cloud, Semaphore (SMS), Firebase (push), EAS (builds) and the Google Play Store. This page lists, for each one, what to create, which settings to fill and what code is still to be written. It contains no keys and no real numbers; keep it that way.

Where a setting is marked *(new)*, the name is the one proposed here; it is added to `server/src/config/env.js` and `server/.env.example` together with the driver that reads it.

Never put a secret in the repository, in `app.json`, in `eas.json` or in any `EXPO_PUBLIC_` value: those are bundled into the app and readable by anyone who has it.

---

## 1. Supabase Cloud (the database, sign-in and realtime)

**Create**

- A Supabase project in the Singapore region (closest to the Philippines). Note its URL, its anon (publishable) key and its service-role key.
- Phone sign-in: Authentication → Providers → Phone, with an SMS provider for the verification codes. Until the FR-01 codes go through Medify's own SMS module (deferred), this is the provider the hosted platform supports.

**Fill**

| Where | Setting | Value |
|---|---|---|
| The app's build environment (EAS environment variables, see section 4) | `EXPO_PUBLIC_SUPABASE_URL` | the project URL |
| | `EXPO_PUBLIC_SUPABASE_ANON_KEY` | the anon key only |
| | `EXPO_PUBLIC_DATA_SOURCE` | `supabase` |
| The server's environment | `SUPABASE_URL` | the project URL |
| | `SUPABASE_SERVICE_ROLE_KEY` | the service-role key (server only, never in the app) |

**Do**

1. `npx supabase link --project-ref <ref>`, then `npx supabase db push` to apply every migration in `supabase/migrations/` in order.
2. Run the verification files in `supabase/tests/` against a copy of the project (they create and remove test rows), never against the live one with real people's data.
3. Do **not** load `supabase/seed.sql`: it creates the demo accounts with a shared password.
4. Check that `[auth.sms.test_otp]` and the dummy `[auth.sms.twilio]` block in `supabase/config.toml` are local only: they must not be copied into the hosted project's settings.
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
| `SEMAPHORE_API_KEY` *(new)* | the API key |
| `SEMAPHORE_SENDER_NAME` *(new)* | the approved sender name |

**Write**

`createSemaphoreSmsGateway` in `server/src/transport/smsGateway.js`. It throws today, on purpose. It must:

- send `{ to, body }` and return `{ accepted, reference }`, with `reference` the gateway's message id;
- return `accepted: true` **only when Semaphore has queued the message for sending**, and nothing weaker. An accepted FR-05a warning is what allows an account to be erased a month later, and an accepted alert text is what allows its follow-up; a request that was merely received, or an answer that cannot be read, is `accepted: false` or a thrown error;
- throw on a network error or a server error, so the text is retried (once a minute, up to five attempts);
- return `accepted: false` for a refusal (a number the gateway will not text): that is final;
- keep `delivers: true`;
- never log the full number or the API key. Error messages are stored after any number in them is masked, but do not rely on that.

Write its tests against recorded Semaphore answers (accepted, refused, malformed, server error, timeout) before switching `SMS_DRIVER`.

**Delete**

- `SMS_LOG_COUNTS_AS_SENT`: remove it from the server's environment, and remove the setting itself (`server/src/config/env.js`, `server/.env.example`, the log driver's `countsAsSent`) once the Semaphore driver is live. Set to `true` where real people's accounts live, it would let accounts be erased without a warning ever reaching them.

---

## 3. Firebase (push notifications)

Dose reminders already work without Firebase: the phone schedules them itself. Firebase adds remote push for companion alerts on a companion's phone.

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

**Create**

- An Expo account and an organisation for Medify.

**Do**

1. `npx eas-cli@latest login`, then `npx eas-cli@latest init`. This writes the project id into `app.json` (`extra.eas.projectId`) and links the project; commit that change.
2. Before the first `development` build: `npx expo install expo-dev-client`.
3. Set the app's public settings as EAS environment variables for the `preview` and `production` environments: `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`, `EXPO_PUBLIC_DATA_SOURCE=supabase`. Never the service-role key.
4. Let EAS create and keep the Android signing key on the first build. Download a backup of it and store it safely; losing it means a new Play Store listing.
5. `npx eas-cli@latest build --profile preview --platform android` and run the full test checklist (`docs/plans/test-checklist.md`) on the APK, including section 14 ("Needs a real build").

---

## 5. Google Play Store

**Create**

- A Google Play Console developer account.
- The app listing for `com.medify.app`: name, description, screenshots, the privacy policy URL, and the content rating questionnaire.
- The Data safety form: Medify stores a phone number, a name, medicines and dose records; it sends texts and notifications; nothing is sold or shared for advertising.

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
- [ ] The app build has no service-role key and no demo data source (`EXPO_PUBLIC_DATA_SOURCE=supabase`).
- [ ] The test checklist passes on a `preview` build.
- [ ] Before the first testing session, finished text records are kept for 365 days (`update system_timing set sms_ledger_days = 365;`, see `study-extract.md`).
