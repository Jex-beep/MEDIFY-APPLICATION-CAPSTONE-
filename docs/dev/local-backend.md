# Running Medify against the local Supabase stack

Iteration 3 connects the app to Supabase. This page covers starting the local stack, signing in, and switching back to demo data. Everything here is **local development only**.

## 1. Start, reset, verify, seed

You need Docker running. The Supabase CLI runs through `npx`; no global install is needed.

```bash
npx supabase@latest start      # or: npm run db:start
npx supabase@latest status     # prints the API URL and the anon key
npx supabase@latest db reset   # WIPES local data, re-applies every migration, runs supabase/seed.sql
npm run db:verify              # schema_verification.sql + companions_, supply_, record_ and account_verification_1/_2.sql: every check raises on failure
npm run db:seed                # re-run the demo data at any time (re-runnable)
```

- After changing `supabase/config.toml`, restart the stack: `npx supabase@latest stop` then `npx supabase@latest start`.
- `db:verify` can be run repeatedly. It creates and deletes its own test users and never touches the demo accounts.
- New migrations: `npx supabase@latest migration up` applies only the pending ones. Never edit a migration that has already been applied.

**Troubleshooting: `start` stops with "container is not ready: unhealthy".** On Windows, a slow container (usually Studio or pg-meta) can miss its health check under load, and the CLI then stops the whole stack. Only in that case, start it with `npx supabase@latest start --ignore-health-check`, then run `npx supabase@latest status`: the API URL and the database must be listed as up before you use the app or run `db:verify`. Use the plain `start` normally.

## 2. App configuration (`.env.local`)

Copy `.env.example` to `.env.local` (git ignores it) and fill in the anon key from `npx supabase@latest status` (`ANON_KEY`, or the `sb_publishable_…` key):

```
EXPO_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321
EXPO_PUBLIC_SUPABASE_ANON_KEY=<anon key from supabase status>
EXPO_PUBLIC_DATA_SOURCE=supabase
```

**Never put the service-role key (or `sb_secret_…`) in any `EXPO_PUBLIC_` variable.** It bypasses row-level security, and everything in `EXPO_PUBLIC_` ends up in the app bundle. It belongs only in `server/.env`.

Restart `npx expo start` after editing `.env.local`; Expo reads it at startup.

Optional: `EXPO_PUBLIC_APK_URL=https://…/medify.apk` shows "Download the Android app (APK)" on the landing page. Only an `https:` address is used; anything else (or leaving it out) shows "The Android app is being tested. Ask the Medify team for a test copy." and no link.

### Devices

- **Web and the iOS simulator:** `http://127.0.0.1:54321` works as is.
- **Android emulator:** use `EXPO_PUBLIC_SUPABASE_URL=http://10.0.2.2:54321`.
- **Physical device:** use your computer's LAN address, for example `http://192.168.1.20:54321`, and make sure the phone is on the same network. Expo Go normally allows plain `http` to a local address; a development build may need a cleartext setting.

## 3. Signing in locally

### Demo accounts (from `supabase/seed.sql`)

Every demo account uses the password **`medify-demo`**.

| Mobile number | Name | Account state | What you see |
|---|---|---|---|
| 0917 000 0001 | Rosa Dela Cruz | active | Medicines of every regimen; Metformin 8:00 am confirmed at 8:03 am (once it is past 8:03 am); Prednisone under Stopped. Companion: Miguel (active). A request from Miguel to be his companion. Her own request to 0917 000 0011. Supply: Metformin 4 left (running low), Amlodipine 42 (warns 5 days before), Paracetamol 20 (as needed); Amoxicillin and Vitamin D not counted yet. Record: 5 weeks of dose history. |
| 0917 000 0002 | Miguel Santos | active | No medicines. Looks out for Rosa (active) and Ana (account not active). One "not confirmed" alert about Rosa, and Ana's suspension notice, in Alerts. |
| 0917 000 0003 | Ana Reyes | deactivated | "Reactivate your account?" prompt over Today |
| 0917 000 0004 | Ben Cruz | deletion requested (20 days) | "Cancel account deletion?" prompt with the date |
| 0917 000 0005 | Carla Lim | deactivated by an administrator (also banned in the auth service) | Sign-in refused with the administrator message |
| 0917 000 0006 | Dante Cruz | deletion requested, due an hour before the seed | Miguel is his companion. The scheduler's first purge run erases him; Miguel then gets "Dante Cruz's account has been deleted…" and signing in as 0006 says "Those details do not match an account." |
| 0917 000 0007 | Lito Garcia | deletion requested (4 days) | "Cancel account deletion?" prompt; "Deleted on …" in the administrator's list |
| 0917 000 0008 | Mara Torres | administrator | Accounts and Audit Log only |
| 0917 000 0009 | Jo Dela Cruz | administrator | Accounts and Audit Log only |
| 0917 000 0024 | Nena Ramos | deactivated by herself, 20 days short of a year ago | "Reactivate your account?" prompt over Today. Her 30-day warning is due: see "Deactivated for a year" below. |
| 0917 000 0025 | Oscar Lim | deactivated by himself a year and 40 days ago, warned 35 days ago | The scheduler's first purge run erases him (the seed records his warning as sent); signing in as 0025 then says "Those details do not match an account." |

Rosa's Paracetamol (as needed) was recorded yesterday at 9:10 pm and today at 7:40 am. A seed run before 7:40 am leaves today's out, because an intake is never recorded in the future; re-run the seed later in the day to get it.

Today's earlier doses of Rosa's medicines exist, so past-grace ones show as "Not confirmed in time" once the scheduler marks them missed (section 5). Re-run `npm run db:seed` for a fresh day.

### Creating an account: test numbers and code

The local stack sends no real SMS. These numbers accept the code **`123456`** (`[auth.sms.test_otp]` in `supabase/config.toml`):

- 0917 000 0010
- 0917 000 0011
- 0917 000 0012
- 0917 000 0013 and 0917 000 0014 (used by the companions integration test)
- 0917 000 0015 (used by the supply integration test)
- 0917 000 0016 and 0917 000 0017 (used by the record integration test)
- 0917 000 0018 and 0917 000 0019 (used by the account integration test)
- 0917 000 0020 (used by the as-needed integration test)
- 0917 000 0021, 0917 000 0022 and 0917 000 0023 (used by the phone-change integration test: the account, its new number, and its companion). The "Change your number" walkthrough below also uses 0023 as the new number; the integration test deletes that account when it starts (with the service key).

Any other number fails with "We could not send the SMS." To reuse a test number, delete its user in Studio (http://127.0.0.1:54323, Authentication), or run `npx supabase@latest db reset`.

**Why a dummy Twilio provider is enabled:** GoTrue turns phone sign-in off entirely unless an SMS provider is enabled. `config.toml` therefore enables `[auth.sms.twilio]` with obvious dummy values (`AC_local_dev_dummy`, `MG_local_dev_dummy`, `local-dev-dummy-not-a-secret`). They are not secrets and reach nothing: test numbers never call the provider. A real deployment must replace this block, with the real token supplied through `env()`.

### Timezones: device vs profile

- **A new account takes its timezone from the device at sign-up** (`Intl.DateTimeFormat().resolvedOptions().timeZone`, sent as sign-up metadata). The server generates doses on the wall clock of `profiles.timezone`; the app shows days and parts of the day in the device's timezone. If they differ, times look shifted. For example, signing up from a PC set to Taipei stores `Asia/Taipei` (UTC+8, same offset as Manila, so nothing visibly moves). A PC in another offset would store that zone. Seeded demo accounts are `Asia/Manila`. Changing a profile's timezone, and a "your phone's time zone differs" notice, are deferred.
- To change one locally: `update profiles set timezone = 'Asia/Manila' where id = '<user id>';` in Studio's SQL editor (any name in `pg_timezone_names`).
- Record (iteration 6) works out every day, week and month in the owner's timezone on the server, and sends back local days and times, so the app never formats those instants itself. "Today" on Record is the owner's date from the server, not the device's.
- All dose generation is independent of the database session's timezone (PostgREST sessions run in UTC). `npm run db:verify` section 10 checks this.

### Companions walkthrough

The seed gives Miguel one alert about Rosa: her latest dose today whose grace had passed when you seeded, marked missed. If you seed before about 6:15 am Manila time there is none yet, so the seed uses yesterday's 9:00 pm Metformin instead, and that alert is not on today's card.

1. Sign in as Miguel (0917 000 0002). The Companions tab shows a badge, Today shows the alert banner, and Alerts shows the FR-34 text. People you look out for lists Rosa (Active, View medicines) and Ana (Account not active).
2. In another window, sign in as Rosa (0917 000 0001). Companions shows Miguel as her companion, her request to 0917 *** 0011, and Miguel's request to her. Only the seeded alerted dose says "Your companion was told at …".
3. Pause, resume or end on Rosa's side and watch Miguel's open view of her medicines switch to "You can no longer see …" and back.
4. Sign out of Miguel's window and create the account 0917 000 0011 (code 123456): Rosa's request is waiting on Companions at once. Accepting replaces Miguel as Rosa's companion.
5. Sign in as Ana (0917 000 0003) and reactivate: Miguel gets "Ana's account is active again…" live.

With the scheduler running (section 5), alerts for new missed doses arrive in Alerts within a minute of grace ending. Push is attempted only for companions with a registered device; the in-app notice is the delivery.

### Supply walkthrough

1. Sign in as Rosa (0917 000 0001). The Supply tab shows a badge of 1, and Today shows "Metformin is running low" with "Go to Supply".
2. Supply lists Metformin (4 left, about 2 days), Amlodipine (42 left, about 6 weeks, warns 5 days before), Paracetamol (20 left, taken when needed, so no estimate), and Amoxicillin and Vitamin D as "Not counted yet". Prednisone is stopped, so it is not listed.
3. "I collected a refill" on Metformin, enter 60, Save: "Refill saved". The badge and the banner go away.
4. Confirm a due Metformin dose on Today: Supply shows one fewer at once, and in any other window signed in as Rosa. Undo gives exactly that one back. A dose is never blocked because the count is 0.
5. Sign in as Miguel and open Rosa's medicines: companions never see supply.

The in-app banner and badge always show while a medicine is low. The scheduler (section 5) also sends a device notification, once per low spell, only between 8 am and 8 pm in the account's timezone; outside those hours it waits. Recording a new count clears it, so the next low spell is warned about again.

### As-needed doses walkthrough (iteration 9)

1. Sign in as Rosa (0917 000 0001). Under the scheduled doses on Today ("To take" and "Taken"), "As needed" shows Paracetamol with "Last recorded today at 7:40 am." (or yesterday at 9:10 pm, see the seed note above). The counters do not change: they count scheduled doses only.
2. "Record a dose" opens "Record a dose of Paracetamol?". Within an hour of the last record, a notice says when it was and how long ago, and the button reads "Record another dose". Recording takes one from Supply (20 to 19), and the card shows "Undo" with "Available until …" (two hours).
3. Record again from a second browser tab that has not refreshed: the server's question appears instead of a silent second record. The first tab updates by itself.
4. DevTools offline, then "Record dose": "We could not reach Medify, so we cannot tell whether this was recorded…". Back online, the same dialog's button records it once only (check History).
5. Undo: the card goes back to the earlier "Last recorded" line and Supply goes back up by one. An Undo is kept in the database but never listed.
6. Record → History lists the intake with the status "As needed" ("Taken at 2:05 pm, 13 Nov"); the status filter "As needed" lists only intakes. This Week's totals, the bars, the PDF, patterns and compare never include them. Miguel sees the intake in Rosa's History and has no way to record.
7. Editing a scheduled medicine to "only when I need it" after one of today's doses: today's remaining doses stay on Today, guarded and alerting as before; "Record a dose" appears from tomorrow, when the change starts. Change it back afterwards.
8. Stop Paracetamol on Medicines: it leaves the section. Start it again: it returns.

Medify never says whether another dose is a good idea: it records what you tell it, shows the last time, and asks once more within the hour.

### Dose reminders walkthrough (iteration 10)

Reminders are local notifications that the phone schedules itself from the server's dose rows for the next 48 hours, topped up whenever the app is opened. There is no push server and no device token. They need Supabase mode: in mock mode and on the web, My Account says reminders are not available and nothing is scheduled.

**Expo Go or a development build**

- **Expo Go on Android** shows local notifications, so the whole flow can be tried there. Expect one console warning when the app starts ("expo-notifications … not fully supported in Expo Go"): it is about remote push, which Medify does not use. In Expo Go the notification carries Expo Go's name and icon, the permission belongs to Expo Go, and reminders are not re-armed after the phone restarts.
- **A development build** (`npx expo run:android`, or `npx eas-cli@latest build --profile development`) shows Medify's own white notification icon on a dark green circle (`assets/images/notification-icon.png`, written by `node scripts/generate-app-icons.mjs`) and re-arms reminders after a reboot. Use it for the acceptance run before go-live. A web build never schedules anything.
- iOS uses the same code but has not been checked.

**Trying it on an Android phone**

1. Start the stack and Expo over LAN (sections 1 and 2) and sign in as Rosa (0917 000 0001) on the phone.
2. Today shows "Turn on dose reminders?". "Turn on reminders" opens Android's permission prompt (Android 13 and later; older versions allow notifications without asking). Allow, and the card goes. "Not now" hides it until the app is restarted; My Account → "Dose reminders" has the switch at any time.
3. Make a dose due in about three minutes: Medicines → add a medicine (for example "Test", 1 tablet) with a time three minutes from now, every day. Saving updates the phone's reminders straight away. Keep the time at least a minute ahead: a reminder is never set for a time that has already passed.
4. Lock the phone and wait. The notification reads like "Test — 3:42 pm" with the strength and "Open Medify to confirm when you have taken it." underneath (mockup 172). It may arrive a few minutes late if the phone is dozing (no exact-alarm permission is asked for).
5. Tap it: Today opens with the confirmation dialog for that dose. Nothing is recorded until you press Confirm; "Not now" leaves it due. A tap on an old reminder while someone else is signed in, or while signed out, opens nothing.
6. Confirm or skip a dose before it is due and its reminder never comes. Confirming in the browser while the phone app is open also removes it; a delivered notification leaves the tray the next time the app comes to the foreground.
7. Delete or stop the test medicine afterwards (or `npm run db:seed`).

**Permission and privacy settings**

- To try the refused path, deny the prompt twice (or turn notifications off for the app in Settings → Apps → Medify or Expo Go → Notifications). My Account then explains, and "Open phone settings" opens the app's page in Settings. Allowing there and coming back turns reminders on without another tap.
- To reset the prompt in Expo Go, clear Expo Go's storage or reinstall it; in a development build, clear the app's storage.
- The reminder names the medicine and strength. To hide that on a locked screen, turn on "Hide sensitive content" (Settings → Notifications → Notifications on lock screen, or Privacy, depending on the maker). The "Dose reminders" channel is private, so the phone then shows only that there is a notification from the app, not its text.
- The channel's sound and importance are fixed once the app has created it; changing them in a later version needs a new channel id.

### Offline mode walkthrough (iteration 11)

Offline mode is on the phone only, in Supabase mode. On the web and in mock mode nothing is saved or queued, and Today shows no offline banner (the web behaves as before: "we cannot tell whether this was recorded").

**What the phone keeps** (the app's private storage, folder `medify-offline`):

- `queue-<account id>.json` in the document directory (kept by Android): the confirmations and skips waiting to sync, and the "needs your attention" notices. It stays after sign-out and is sent the next time that account signs in on this phone; a deletion request removes it.
- `day-<account id>.json` in the cache directory (Android may clear it): the last Today list read from Medify, for that day only.
- `account.json` in the document directory: the signed-in account, so Today opens offline after a restart. Deleted on every sign-out.

In Expo Go these files belong to Expo Go; clearing Expo Go's storage removes them. They may be listable with `adb shell run-as host.exp.exponent ls files/medify-offline` (debuggable builds only; not yet tried on a device, so the package name and path may differ).

**Trying it on an Android phone (Expo Go)**

1. Start the stack, the scheduler (section 5) and Expo over LAN (`npx expo start --lan`), and sign in as Rosa (0917 000 0001) on the phone. Open Today once while online so the list is saved.
2. Make a dose that becomes due while you are offline: Medicines → add a medicine (for example "Test", 1 tablet, high priority) with a time a little over an hour from now, every day. Its card says "You can confirm this from h:mm" (the dose opens before its time); pick the time so that this is about five minutes away. High priority has a 15-minute grace period.
3. Turn on airplane mode (and make sure Wi-Fi is off). Within 30 seconds, or on pull to refresh, Today shows "You are offline. Showing the list saved at h:mm." The cards keep changing state on time from the saved times: the test dose turns due at its opening time without a connection.
4. Kill the app and reopen it in airplane mode: Today opens with the saved list (also more than an hour after the last sign-in).
5. Confirm the test dose. The dialog says it will be saved on this phone; the card shows "Waiting to sync" and "Taken at …, saved on this phone". The banner counts the waiting confirmations. Its reminder does not fire, and it cannot be confirmed twice.
6. Undo (before any send was tried) takes it off the queue: the card is due again and nothing reaches Medify. Confirm it again.
7. Turn airplane mode off. Within 30 seconds (or with "Try again" on the banner) the badge goes. In the browser, Rosa's Today and Record show it confirmed at the time you tapped, not the time it synced.
8. **Late arrival:** with the scheduler running, confirm a high-priority dose offline about 5 minutes after its time and stay offline until grace has passed by a minute or more (about 11 minutes). Miguel gets the alert marked "could not be verified", not "missed", because the phone had not synced. Go back online: the dose shows confirmed on time, and Miguel gets "Rosa has now confirmed the dose", saying it reached Medify later.
9. **Already logged elsewhere:** confirm a dose offline, confirm the same dose in the browser, then go online. The phone shows the information notice "already logged … on another device"; there is one confirmation on the server.
10. **Sign-out with waiting items:** confirm offline, then sign out. The dialog warns that confirmations have not reached Medify; "Stay signed in" keeps you in, "Sign out anyway" signs out. Sign in as Miguel: none of Rosa's list or items show. Sign in as Rosa again online: the waiting item is sent.
11. Delete the test medicine afterwards (or `npm run db:seed`).

Queued actions older than 72 hours (`system_timing.offline_max_age_hours`) are refused by the server and shown as "needs your attention". Nothing is sent while the app is closed.

### Record walkthrough

The seed gives Rosa five weeks of history (the 35 days before the seed day): most doses taken on time, and a few confirmed late, skipped, withdrawn (Undo) or missed. It is the same for any seed run on the same day; a seed on another day gives different numbers.

1. Sign in as Rosa (0917 000 0001) and open Record. This week shows the on-time percentage, the counts and one card per medicine. Today's doses that are not due yet are not counted. "This month" switches the range.
2. History: search "met", filter by status ("Not confirmed"), dates ("Last month") and sort ("Status"). "Show more" loads the next 25. A withdrawn dose shows "Confirmation withdrawn at …".
3. Compare, Patterns (by time of day, and the trend for each medicine) and Missed doses (last full week, Monday to Sunday).
4. Save this record: pick From and To (up to one year), then "Download PDF" on the web or "Save as PDF" on a phone.
5. Sign in as Miguel (0917 000 0002): People → Rosa → "See Rosa's dose record" shows her summary and history, view only.

**Saving a PDF on the web:** "Download PDF" makes the PDF in the browser and saves it straight to your downloads, with no print window. The file is named like `Medify-record-Rosa-Dela-Cruz-14-20-Sep-2026-20260921-081512.pdf` (the name, the dates, then when it was made), so every download gets its own name. The first download loads the PDF maker, so it needs the internet connection once; after that the browser has it. "Print" is still there as the second choice: it opens the browser's print window, where "Save as PDF" (or "Microsoft Print to PDF") saves the same report. Medify cannot tell whether the browser finished saving, so it says "Downloading … Check your Downloads folder" and never "saved". On Android and iOS, Medify makes the PDF and offers "Share or save", with the same kind of file name.

### Account and Administrator walkthrough (iteration 7)

**My Account.** Sign in as Rosa (0917 000 0001) and choose "Rosa" in the header (on a phone, "My Account"). The tab bar stays, with no tab selected.

1. Change the name or add an email, then Save: "Your details are saved." and the header name changes. The mobile number field is read only; "Change number" under it changes it (see below).
2. "Change password" asks for the current and the new password. A wrong current password gives "That is not your current password. Try again." Other signed-in devices stay signed in.
3. Create 0917 000 0010 (code 123456) for the next steps, so the demo accounts stay as they are. Deactivate: the dialog, then you are signed out with "Your account is deactivated." Sign in again and choose "Reactivate account".
4. Request deletion: the page asks for the password. You are signed out with "Your account will be deleted on {date}." Sign in again and choose "Cancel deletion".

**Change your number (iteration 9).** Create 0917 000 0010 (code 123456) so the demo accounts keep their numbers. Your account → "Change number":

1. A wrong password is refused ("That is not your password. Try again.") and no code step opens. Rosa's number (0917 000 0001) as the new number gives "That number already has a Medify account."; your own number gives "That is already your number." "Send code" twice within a few seconds gives the rate-limit message.
2. The right password and 0917 000 0023: "Check your new phone" with the masked number. A wrong code is refused and nothing changes. Closing the dialog here changes nothing either.
3. Code 123456: the dialog closes, the notice says "Your mobile number is now 0917 000 0023. Use it the next time you sign in." and the field shows it.
4. Sign out: the old number no longer signs in, the new one does. Companion arrangements are unchanged; a request sent to the old number no longer reaches the account, one sent to the new number does.
5. Change it back to 0917 000 0010 the same way, or delete the account in Studio, or reset the database.

The auth service changes the number only after the code is checked. The password check is done by the app with a fresh sign-in (the auth service cannot check it for a number change), so a stolen signed-in session could still start a change: listed for go-live hardening.

**Asking for the password again.** Deleting the account and changing the password both ask for the password again. The app signs in once more with it on a separate, temporary connection (the password goes only to `/auth/v1/token`, never to `/rest/v1/rpc/*`). The database accepts a deletion request only from a session that a password sign-in created in the last 5 minutes, so an old or code-only session cannot ask for deletion. A deletion request signs the account out on every device.

**The purge.** With the scheduler running (section 5), accounts whose 30 days are over are erased within the hour: the first pass after the scheduler starts runs the purge, then once an hour. Everything the account owns goes with it, and everyone it was paired with gets a notice. Re-run `npm run db:seed` to bring Dante back.

**Deactivated for a year (iteration 12, FR-05a).** An account its holder deactivated is erased one year after the deactivation, but only after a text warning it 30 days before was accepted by an SMS gateway, and never sooner than 30 days after that text or before the day after the date the text states (in the account's time zone). Accounts an administrator deactivated, and administrators, are never erased by this rule. Signing in and reactivating stops it; deactivating again starts a new year. The deactivate card and dialog in Your account state the rule.

1. **Default settings** (`SMS_DRIVER=log`, `SMS_LOG_COUNTS_AS_SENT=false`). Start the scheduler (section 5). At start-up it says the SMS driver "log" accepts nothing. The first purge pass logs `[purge-warning] 1 warning(s) waiting: no SMS gateway is set up, so no deactivated account will be erased`: Nena (0024) is not warned and never erased. Oscar (0025), whose warning the seed recorded as sent, is erased on that same pass, together with Dante (0006).
2. **With the local-testing switch.** Stop the scheduler, run `npm run db:seed`, set `SMS_LOG_COUNTS_AS_SENT=true` in `server/.env`, and start it again. The start-up line says the log driver counts a logged text as sent. The first pass logs `[sms:log] would text the number ending 0024: Medify: your account is deactivated. It will be permanently deleted, with all its records, after <date>. …`, with the date 30 days ahead (Manila), then `[purge-warning] sent 1, …`. The next hourly pass sends nothing more. Nena is still there: her purge waits 30 days after the text and the end of the stated day.
3. **Reactivating.** Sign in as Nena (0917 000 0024, `medify-demo`) and choose "Reactivate account". From then on no purge can happen for her; deactivating again (Your account) starts a new year and needs a new warning.
4. `npm run db:seed` brings Nena and Oscar back as they were. **Set `SMS_LOG_COUNTS_AS_SENT` back to `false`** when you are done: it is for local testing only, and anywhere real people's accounts live it would erase accounts that were never texted.

**Administrator.** Sign in as Jo Dela Cruz (0917 000 0009) or Mara Torres (0008), password `medify-demo`. The app opens on Accounts; Today and the other tabs are not reachable.

1. Accounts shows names, masked numbers (0917 *** 0001), the status and the registration date, with search and filters. Administrators are not listed. Administrators never see medicines, doses, supply, records or email.
2. "Deactivate" on Miguel: he is signed out everywhere and his sign-in shows the administrator message; Rosa's Alerts says his account isn't active. "Reactivate" lets him sign in again.
3. Self-deactivated accounts (Ana) can be deactivated by an administrator but only reactivated by the person. A deletion request has no administrator action.
4. Audit Log lists every administrator action with the time, the administrator and the account (an erased account shows as "Deleted account"). The app and ordinary database roles cannot change or delete it. Only the database owner can switch the guard off; the local verification scripts do, for their own test rows.

**Hosted project settings.** In the hosted project's Auth settings, turn **"Require current password when updating" ON** (`require_current_password = true` here) and leave **"Secure password change" OFF** (`secure_password_change = false`). The first makes the auth service check the current password whenever it can; the app also checks it with a fresh sign-in, because the auth service skips that check for a session that began with an SMS code. The second would require a code by SMS to change a password, and Medify cannot send SMS yet. After the SMS code at sign-up, the app signs in again with the password and ends the code-only session, so no account keeps a session that could change the password without the current one (accounts created before this keep theirs until they sign out).

Administrators are granted only by SQL run as `postgres` (the seed, or `insert into admins (account_id) values ('<id>')` in Studio). There is no way to become one from the app.

### Calendar export walkthrough (iteration 8)

1. Sign in as Rosa (0917 000 0001) and open Medicines. The card "Add these times to your calendar" sits above the list on a wide screen and below it on a phone. It shows only while at least one medicine is taken with set times.
2. "Save my schedule" makes a calendar file on the device from a fresh medicine list. On the web it downloads as `Medify-schedule-Rosa-Dela-Cruz-YYYYMMDD-HHMMSS.ics` and the notice says it is downloading (never "saved"). On a phone the share sheet opens; save it to Files or open it in a calendar app.
3. Open the file in a text editor: lines end in CRLF, long lines are folded, there is one `VTIMEZONE` for the account's timezone (`Asia/Manila`), and stopped and as-needed medicines are left out. Fixed times are 15-minute events; a morning/afternoon/evening window spans the window. Doses already over today start tomorrow.
4. Google Calendar (web): create a calendar such as "Medify test", then Settings → Import and pick that calendar. Importing the same file again updates the events instead of adding copies (stable UIDs). After changing a medicine, remove the old Medify events first: a calendar never deletes an event that is missing from a newer file. Google Calendar for Android does not import `.ics` files from the share sheet; import on the web.
5. The times are pinned to the account's timezone (`profiles.timezone`, the zone the server schedules in), so a calendar in another zone shows the same moment converted. No calendar permission is asked for anywhere: it is only a file.

### Voice (web) walkthrough (iteration 12)

Saying a medicine's name on Today opens that dose's confirmation prompt (mockup 184). Nothing is recorded until "Yes, I took it" is pressed. It uses the browser's own speech recognition, so it works in **Chrome or Edge on the computer**, opened at `http://localhost:8081` (a secure context is required: a phone browser opened over LAN http, Firefox, and Expo Go show no voice control). The browser may send the sound to its own speech service; Medify gets only the text and keeps none of it.

1. Start the stack and `npx expo start`, press `w`, and sign in as Rosa (0917 000 0001) at a time when one of her doses is due (or re-run `npm run db:seed`).
2. At the bottom of Today, press "Say a medicine". The first press does not listen: the privacy line appears under the bar, with "Press “Say a medicine” again to start listening." Press it again: the browser asks for the microphone; allow it. The bar shows a green dot, "Listening…" and "Stop", and the privacy line stays (without "press again"). Later presses listen at once.
3. Say the name of a due medicine, for example "Metformin". Its card gets a green outline, the bar shows the name, and the prompt asks "Did you take Metformin, 500 mg?" with "Metformin — 8:00 pm" (which dose) and "Nothing is recorded until you confirm on screen."
4. "Cancel" closes it and records nothing. "Yes, I took it" records the dose exactly as a tap does (Undo on the card, supply count, Record).
5. Say a medicine with no dose open now, or something that is not one of today's medicines, or say nothing for 10 seconds: a notice says what to do, and nothing opens. If the microphone was blocked, the notice says how to allow it.

Mock mode keeps the voice bar in a browser that can listen.

### Voice on the Android phone (iteration 18)

On the Android app, saying a medicine's name on Today opens that dose's confirmation prompt, the same as on the web. It uses the phone's own speech recognition through the `expo-speech-recognition` package. That package has native code, so **Expo Go cannot do this**: Expo Go shows no voice bar. You need your own build of the app on the phone. These steps make a debug build on your computer. No Expo account is needed.

**What you need**

- The Android SDK and JDK 17 (both are on the team machine). `adb devices` in a terminal should work.
- An Android phone with the Google app installed (it provides the speech service) and a USB cable.
- On the phone, turn on USB debugging: Settings → About phone → tap "Build number" seven times, then Settings → System → Developer options → USB debugging. Plug the phone in and tap "Allow" on the "Allow USB debugging?" question. `adb devices` now lists the phone as `device` (not `unauthorized`).

**Use mock mode for the voice run.** It needs no backend. In `.env.local` set `EXPO_PUBLIC_DATA_SOURCE=mock` (see section 4). Rosa is always signed in.

**Build and install**

```bash
npx expo run:android --device
```

Pick your phone from the list. The first build takes several minutes. It creates an `android/` folder; git ignores it, and you must never edit it by hand (change `app.json` instead). The app installs as "Medify" and opens. It loads its code from Metro on your computer, over the USB cable. If the phone shows "Unable to load script", run `adb reverse tcp:8081 tcp:8081` and reload (shake the phone, then "Reload"), or put the phone on the same Wi-Fi as the computer. Later runs are faster. After you change only JavaScript, `npx expo start` is enough; run `npx expo run:android --device` again after you change `app.json` or a package with native code.

**Pick the evening day.** Mock mode starts on the morning day. For the voice run, open the evening day (Rosa at 7:55 pm; the clock then runs at normal speed):

```bash
adb shell "am start -W -a android.intent.action.VIEW -d 'medifyapp://?scenario=evening' com.medify.app"
```

Type it as one line, with both kinds of quotes as shown (it works in PowerShell and in Git Bash). `medifyapp` is the app's scheme in `app.json`; the link opens Today (`/`), which loads the evening day in a debug build in mock mode only. Today should show Rosa's evening, with Metformin due at 8:00 pm. If it still shows the morning day, close the app and run the command again. On this day the Metformin 8:00 pm dose can be confirmed, and both Losartan doses are done, so "Losartan" has no dose open. To start again from 7:55 pm, run the command again.

**What to check**

1. At the bottom of Today, press "Say a medicine". The first press does not listen and Android does not ask for the microphone yet. The phone privacy line appears: "Your phone turns what you say into text. …", with "Press “Say a medicine” again to start listening."
2. Press it again. Android asks whether Medify may record audio. Allow it ("While using the app"). The bar shows a green dot, "Listening…" and "Stop". You have 10 seconds after you allow it, however long you took to answer.
3. Say "Metformin". The 184 prompt opens: "Did you take Metformin, 500 mg?" and "Nothing is recorded until you confirm on screen." "Cancel" records nothing. "Yes, I took it" records the dose, the same as a tap.
4. Say "Losartan": "No dose of Losartan can be confirmed right now." Say nothing: "Medify did not hear anything." after about 10 seconds.
5. Press "Stop" while it listens: back to "Say a medicine", with no notice.

The full list of checks is section 23 of `docs/plans/test-checklist.md`.

**Where the speech is turned into text.** If the phone has an English model for on-device recognition, Medify uses it and the sound stays on the phone. If not, the phone's speech service (usually Google's) does it and may receive the sound. To see which you have, and to download English: Settings → Security and privacy (on some phones just "Privacy") → On-device speech recognition. The name of this menu differs between phone makers. Medify never starts a download by itself. With English downloaded, voice works in airplane mode; without it, airplane mode gives "Speech recognition cannot be used right now."

**Resetting the microphone permission.** Settings → Apps → Medify → Permissions → Microphone. Set it to "Ask every time" or "Don't allow" to test the first-time question or the blocked notice again. Or run `adb shell pm revoke com.medify.app android.permission.RECORD_AUDIO`.

**Checking that no sound file is kept.** After a session, `adb shell run-as com.medify.app ls cache files` must show no `.wav` or other sound file. `run-as` works only on a debug build like this one.

**One optional run against the local stack.** Set `EXPO_PUBLIC_DATA_SOURCE=supabase` and use your computer's LAN address for `EXPO_PUBLIC_SUPABASE_URL` (see "Devices" in section 2), restart Metro and sign in as Rosa. A debug build may refuse plain `http` to that address; that is the cleartext setting mentioned under "Devices". If sign-in fails with a network error, do the voice run in mock mode and note it.

**Emulator.** An Android emulator with a "Google Play" system image can test the plumbing: in the emulator's Extended controls → Microphone, turn on "Virtual microphone uses host audio input". It is not good enough for the acceptance run; use a real phone for that.

### Landing page and onboarding (iteration 8)

- **Web:** a signed-out first visit to `/` opens the landing page at `/home`. After a sign-out the app goes to Log in instead (until the page is reloaded). Log in has an "About Medify" link back to `/home`. Signed-in people are sent from `/home` to Today.
- **Android and iOS:** the first launch shows three onboarding slides before Log in; Skip or Get started remembers it on the device. To see them again, clear the app's data (Expo Go: clear Expo Go's storage, or reinstall it).
- **Splash:** a mint background with the logo tile. Expo Go shows the app icon instead of the configured splash (SDK 52 and later); check the real splash in a development or release build (`npx expo run:android`).
- Regenerate the splash image with `node scripts/generate-splash-icon.mjs`.
- **App icon (iteration 9):** `node scripts/generate-app-icons.mjs` writes `icon.png`, the Android adaptive layers (`android-icon-foreground.png`, `-background.png`, `-monochrome.png`) and `favicon.png` into `assets/images/` from the same drawing code (`scripts/lib/`). The adaptive background colour is `#163F35` in `app.json`. Expo Go shows its own icon; the launcher icon needs a development or release build. The iOS icon (`assets/expo.icon`) is still the template.

## 4. Demo data without Supabase

Set `EXPO_PUBLIC_DATA_SOURCE=mock` in `.env.local` (or remove the Supabase values) and restart Expo. Mock mode has no sign-in screens (so no landing page or onboarding either): "Rosa" is always signed in, and `/?scenario=morning|evening|empty|medicines|companions|record|admin` switches the demo day. `admin` signs in an administrator (Jo Dela Cruz) with 8 demo accounts and 5 audit rows; any other scenario brings Rosa back. `record` is the `medicines` day with four weeks of history for Record. `companions` adds an incoming request from Elena, a request to 0917 *** 0011, Elena's medicines under People you look out for, and an unread alert. Every scenario except `empty` has the same supply counts: Metformin 4, Amlodipine 42 and Paracetamol 20 (others not counted). Mock mode works only in development builds; a release build with no Supabase configuration shows "Medify cannot connect right now. Please update the app or try again later."

## 5. The scheduler (missed doses and companion alerts)

The server in `server/` marks doses missed, sends companion alerts and refill warnings, erases accounts whose deletion is due (hourly, the first run at start-up), and tops up every account's doses hourly. It needs the **service-role** key:

```bash
cp server/.env.example server/.env   # then set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY
npm run server:install
npm run dev --prefix server
```

`SUPABASE_URL` is `http://127.0.0.1:54321`; `SUPABASE_SERVICE_ROLE_KEY` is `SERVICE_ROLE_KEY` from `npx supabase@latest status`.

Text messages (iteration 12, the FR-05a warning) have two settings in `server/.env`:

- `SMS_DRIVER`: `log` (the default) writes the text to the log with only the last four digits of the number, and reaches no phone, so it **accepts nothing** and no deactivated account is ever erased. `semaphore` is not built yet and fails loudly; nothing is recorded as sent.
- `SMS_LOG_COUNTS_AS_SENT`: `true` (exactly that word) makes the log driver count a logged text as sent, so the warning-then-purge flow can be followed on demo accounts. **Local testing only**; it is `false` by default and the start-up line says which mode is on.
 Without the scheduler, Today still shows "Not confirmed in time" after grace, with no companion line (nothing was sent, so nothing is claimed).

### Text messages (iteration 13)

Since iteration 13 the server also hands every due-dose prompt (FR-27), every companion alert and its escalation (FR-32, FR-33), the "has now confirmed" follow-up (FR-30c) and the pairing notices (FR-06: paused, resumed, left, deleted, deactivated) to the SMS gateway. Each text is a row in the `sms_messages` table, with no phone number and no message text in it: the number is read, and the text built, at the moment of hand-off. Hand-off is what NFR-06 (prompt) and NFR-09 (alert) measure, so the timing can be checked locally with the log gateway.

**Start the server**

```bash
cp server/.env.example server/.env    # once; set SUPABASE_SERVICE_ROLE_KEY from `npx supabase status -o env`
npm run server:install                # once
cd server && npm start                # or, from the root: npm run dev --prefix server
```

Never commit `server/.env`. The start-up line says whether texts are only logged. Each text appears as one line:

```
[sms:log] would text the number ending 0001: Medify: Test 10 mg is due at 3:42 pm. Open Medify to confirm when you have taken it.
```

Only the last four digits of the number are logged. The text names the medicine, as the push log does: local only.

**1. A prompt (FR-27, NFR-06).** `npm run db:seed`, then sign in as Rosa (0917 000 0001). Medicines → add a medicine (for example "Test", 10 mg, priority "High — tell my companion quickly") with a time two minutes from now, every day. Within a minute of that time the server log shows one `[sms:log]` line to the number ending 0001. Confirming the dose before its time: no text.

**2. The alert and the escalation (FR-32, FR-33, NFR-09).** Rosa is paired with Miguel (0917 000 0002) in the seed. Leave the test dose unconfirmed: at the end of its grace period (15 minutes for High) one alert text goes to the number ending 0002, and Miguel's Alerts shows the alert as before. An hour later (the escalation interval) a second text goes. Confirm the dose between the two and no escalation is sent.

**3. Follow-ups need an accepted alert (FR-30c).** With the default settings the log gateway answers "not accepted", so the alert text is recorded `not_accepted` and the follow-up is cancelled (`alert_not_texted`): the companion is never told "has now confirmed" about an alert they were never texted. Set `SMS_LOG_COUNTS_AS_SENT=true` in `server/.env`, restart the server and repeat step 2: after Rosa confirms, one follow-up line goes to the number ending 0002. Set it back to `false` afterwards. It is for local testing only.

**4. No prompt during the duplicate guard.** Give the test medicine two times ten minutes apart (the guard is half the interval, so five minutes from a confirmation). Confirm the first dose about seven minutes after its time: the guard then runs until two minutes after the second dose's time, and Today shows that dose as blocked ("You do not need to take this again right now"). No prompt text goes for it while the guard runs; it goes on the first pass after the guard ends, and never at or after the dose's grace deadline.

**5. Deactivation (FR-06).** Rosa deactivates her account in My Account: Miguel's number gets the FR-06 notice. After that no prompt and no alert is texted for her.

**The timing (NFR-06, NFR-09)**

```bash
docker exec supabase_db_Medify psql -U postgres -d postgres -c "select kind, status, due_at, handed_off_at, seconds_to_hand_off from v_sms_timing order by due_at desc limit 20;"
```

`due_prompt` rows are NFR-06; `companion_alert` rows are NFR-09. `seconds_to_hand_off` is the time from when the text was due (the dose time, or the grace deadline for an alert) to the gateway's answer; it should be under 60. With the log gateway `status` is `not_accepted` (or `accepted` with `SMS_LOG_COUNTS_AS_SENT=true`).

**Statuses and why a text was not sent.** `queued` (waiting for the next pass, once a minute), `sending` (handed to the gateway; a pass that died is retried after 5 minutes, so one text may repeat after a crash), `accepted`, `not_accepted` (final), `failed` (5 errors in a row), `cancelled`. Every text is checked again just before hand-off, and `cancel_reason` says why one was dropped:

| Reason | Meaning |
|---|---|
| `resolved` | the dose was confirmed, skipped or undone in the meantime |
| `stopped` | the medicine was stopped |
| `too_late` | a prompt that would arrive at or after the dose's grace deadline |
| `pairing_ended` | the pairing ended, or the companion changed |
| `owner_inactive` | the dose owner's account is no longer active |
| `recipient_inactive` | the person to be texted is no longer active |
| `no_phone` | the person to be texted has no number |
| `alert_not_texted` | a follow-up whose alert text was never accepted |
| `stale` | an alert more than the escalation interval (60 minutes) late, for example after the server was stopped for hours; the escalation has its own text, and the in-app alert is unchanged |

```bash
docker exec supabase_db_Medify psql -U postgres -d postgres -c "select kind, status, cancel_reason, attempts, last_error from sms_messages order by created_at desc limit 20;"
```

**Retention of text-message records (iteration 16).** A finished text (`accepted`, `not_accepted`, `failed`, `cancelled`) is deleted once it is older than `system_timing.sms_ledger_days` days (90 by default, 30 to 730): the server runs `purge_old_sms_messages` at most hourly, after the account purge, and logs counts only. A `queued` or `sending` row is never deleted. For a study, raise the setting before the first session (`docs/dev/study-extract.md`). To see what is kept:

```bash
docker exec supabase_db_Medify psql -U postgres -d postgres -c "select status, count(*) from sms_messages group by 1;"
docker exec supabase_db_Medify psql -U postgres -d postgres -c "select sms_ledger_days from system_timing;"
```

### Weekly missed-dose report (iteration 14)

Every Monday from 08:00 in each person's own time zone the server compiles last week's (Monday to Sunday) missed-dose report: one row per person and week in `weekly_missed_reports`, with the count of doses not confirmed in time. It never compiles while a dose of that week is still undecided, and only ever the most recent complete week. The list itself is not stored; Record -> Missed doses works it out when opened. The report is the person's own: no companion sees it, and it is never texted.

**1. Compile.** `npm run db:seed`, then start the server (`cd server && npm start`). The weekly reports are looked for on the first pass after start-up and then at most every 15 minutes. When something is compiled the log shows one line, with counts only:

```
[missed-report] 3 compiled, 0 pushed, 3 in-app only, 0 with nothing missed
```

There is no `[push:log]` line: no phone has registered for push locally, so the in-app card is the delivery ("in-app only" is not a failure). Once a device is registered, the push reads "Your weekly missed-dose report is ready / 3 doses weren't confirmed in time last week. Tap to see which ones." A week with nothing missed is still compiled (count 0) but sends nothing and shows no card. A second pass compiles nothing more.

```bash
docker exec supabase_db_Medify psql -U postgres -d postgres -c "select p.display_name, r.week_start, r.missed_count, r.compiled_at, r.read_at from weekly_missed_reports r join profiles p on p.id = r.owner_id order by r.compiled_at desc;"
```

Rosa's `missed_count` equals what Record -> Missed doses shows for that week.

**2. The card.** Sign in as Rosa (0917 000 0001) and open Record: "Your weekly missed-dose report is ready" is at the top with the count and the week. The count is worked out when Record is opened, so it can be lower than the compiled one after a late offline confirmation, and the card disappears if it reaches zero. "See which ones" opens Missed doses on that week and marks the report read; back on Record the card is gone, also on any other device. Opening Missed doses on that week through the "Missed doses" link marks it read too. Miguel, Rosa's companion, never sees a card on Rosa's record.

**3. See the card again.**

```bash
docker exec supabase_db_Medify psql -U postgres -d postgres -c "update weekly_missed_reports set read_at = null;"
```

To compile again from scratch, `delete from weekly_missed_reports;` and restart the server.

In mock mode (`EXPO_PUBLIC_DATA_SOURCE=mock`, `/?scenario=record`) Rosa's card shows the mock's last complete week; reading it lasts until the app is reloaded.

### Iteration 15

- **Stopping ends the escalation.** Stopping a medicine stops the second alert (FR-33) for its doses already past grace; the first alert still goes. The server summary counts such a dose as `skipped`.
- **Erasing a participant's account on their request** (no 30 days): the operator command `npm run erase-account --prefix server -- --phone <number>`. Runbook: `docs/dev/participant-erasure.md`.
- **Containers** for the web client and the server, with Compose and a Caddy reverse proxy: `docs/dev/deploy.md`.
- **CI**: `.github/workflows/ci.yml` runs the app checks (`tsc`, lint, Jest), the server lint and tests, and the database verification suites on every pull request.

### Iteration 16

- **Forgot password? (reset by code).** Log in -> "Forgot password?" opens `/forgot-password`: the number, the 6-digit code texted by the sign-in service (the same code as sign-up), then a new password (at least 8 characters). Every number gets the same answer ("If 0917 *** 0013 has a Medify account, we've texted it a 6-digit code."), registered or not. Saving signs the account out on every other phone and browser and then signs in with the new password; if that sign-in fails, Log in says "Your password was changed. Sign in with your new password." Locally only the test numbers above (0917 000 0010 to 0023) receive a code, `123456`; an account must exist on that number first (sign up 0917 000 0013, for example). An account an administrator deactivated cannot be reset. In mock mode the code is `123456` for any number. `npm run db:seed` restores the demo passwords.
- **The purge date.** A deactivated account's prompt and banner (and the card on Your account) say "permanently deleted after {date}": the date the 30-day warning gave, or, before any warning, the earliest it could give (one year after deactivation, or 30 days from now if that is later), as a calendar day in the account's time zone.
- **The study extract**: `npm run study-extract --prefix server -- --codes <codes.csv> --out <extract.csv>`. Runbook: `docs/dev/study-extract.md`.
- **Text-message retention**: finished texts are deleted after 90 days (see "Retention of text-message records" under Text messages above).
- **Wording**: the request card, People you look out for, the landing page and the onboarding slides say companion alerts come "in Medify and by text message"; Number confirmed says reminders and alerts about people you look out for are texted to the number.

### Iteration 17

Iteration 17 builds what going live needs: the Semaphore driver for text messages and the "Send SMS" hook that lets the hosted sign-in service text its codes through Semaphore. How to turn them on is in `docs/dev/going-live.md`, sections 1 and 2.

**Locally nothing changes.** Keep `SMS_DRIVER=log` and leave `SEMAPHORE_API_KEY` and `SEND_SMS_HOOK_SECRET` empty in `server/.env`. With no hook secret the server has no `/hooks/send-sms` at all (it answers 404) and its start-up line ends with "send-SMS hook off". Sign-up, a new number and the password reset still use the test numbers in `supabase/config.toml` (`test_otp`, code `123456`): the local sign-in service answers those itself and never calls a hook.

**Calling the hook by hand.** Only to see the hook work; it is not needed for anything else. Use a made-up secret that lives in the shell only, never in `server/.env`. The server must not touch the local database while `SMS_LOG_COUNTS_AS_SENT=true`: the scheduler would count warnings before an account is erased as sent. So it is started below with a database address where nothing answers and a schedule that does not run until 1 January.

1. Make a secret and copy what it prints:

   ```bash
   node -e "console.log('v1,whsec_' + require('crypto').randomBytes(24).toString('base64'))"
   ```

2. Terminal 1, in `server/`: start the server with that secret.

   ```bash
   export SEND_SMS_HOOK_SECRET='<the secret from step 1>'
   SUPABASE_URL=http://127.0.0.1:9 SUPABASE_SERVICE_ROLE_KEY=not-a-real-key SCHEDULER_CRON='0 0 1 1 *' \
     SMS_DRIVER=log SMS_LOG_COUNTS_AS_SENT=true npm start
   ```

   After a few seconds the log says "falling back to defaults" (expected: no database) and then "send-SMS hook on at /hooks/send-sms".

3. Terminal 2, in `server/`: send a signed request, the way the sign-in service would. The first argument is the request's id; leave it out for a new one.

   ```bash
   export SEND_SMS_HOOK_SECRET='<the same secret>'
   node --input-type=module -e "
   import { createHmac, randomUUID } from 'node:crypto'
   import { parseHookSecrets } from './src/auth/webhookSignature.js'
   const [key] = parseHookSecrets(process.env.SEND_SMS_HOOK_SECRET)
   const id = process.argv[1] || randomUUID()
   const timestamp = String(Math.floor(Date.now() / 1000))
   const body = JSON.stringify({ user: { phone: '639170000013' }, sms: { otp: '123456', phone: '639170000013' } })
   const signature = createHmac('sha256', key).update(id + '.' + timestamp + '.' + body).digest('base64')
   const answer = await fetch('http://127.0.0.1:8787/hooks/send-sms', {
     method: 'POST',
     headers: { 'content-type': 'application/json', 'webhook-id': id, 'webhook-timestamp': timestamp, 'webhook-signature': 'v1,' + signature },
     body,
   })
   console.log(answer.status, await answer.text())
   " msg_one
   ```

   What to see:
   - It prints `200 {}`. Terminal 1 shows "would text a sign-in code to the number ending 0013" and "code texted to the number ending 0013". The code itself (`123456`) appears nowhere in the log.
   - Run the same command again with `msg_one`: `200 {}` again, but the log says "repeated request: the code is not texted again".
   - An unsigned request is refused: `curl -i -X POST http://127.0.0.1:8787/hooks/send-sms -H "content-type: application/json" -d "{}"` answers `401`, and the log says "refused a request: missing_headers".
   - With `SMS_LOG_COUNTS_AS_SENT=false` the signed request answers `500` ("The code could not be sent. Try again in a minute."), because the log driver reaches no phone.

4. Stop the server (Ctrl+C) and close both terminals, so the made-up secret is gone.

## 6. Tests

On a fresh clone, run `npx expo start` once before `npx tsc --noEmit`: it writes the route types (`.expo/types/router.d.ts`) that the typecheck needs.

```bash
npx jest --coverage                 # unit tests (always mock data)
npm run server:test                 # scheduler tests
MEDIFY_INT=1 npm run test:int       # integration tests against the running local stack
```

The integration tests sign up 0917 000 0010, 0013 to 0019, 0020 (as needed) and 0021 to 0023 (changing the number). The account and phone-change suites need `SUPABASE_SERVICE_ROLE_KEY` (they skip without it); the account suite also signs in as the seeded administrator 0917 000 0009. To clean up a leftover account first, also set `SUPABASE_SERVICE_ROLE_KEY` in the shell for that run (never in `.env.local`).

> Testing two accounts in one browser: sign in with "Remember me" off in each tab (each tab keeps its own session). With "Remember me" on, tabs share one saved session, so the last sign-in applies to every tab.
