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

1. Change the name or add an email, then Save: "Your details are saved." and the header name changes. The mobile number is read only (changing it needs SMS verification, which is not built).
2. "Change password" asks for the current and the new password. A wrong current password gives "That is not your current password. Try again." Other signed-in devices stay signed in.
3. Create 0917 000 0010 (code 123456) for the next steps, so the demo accounts stay as they are. Deactivate: the dialog, then you are signed out with "Your account is deactivated." Sign in again and choose "Reactivate account".
4. Request deletion: the page asks for the password. You are signed out with "Your account will be deleted on {date}." Sign in again and choose "Cancel deletion".

**Asking for the password again.** Deleting the account and changing the password both ask for the password again. The app signs in once more with it on a separate, temporary connection (the password goes only to `/auth/v1/token`, never to `/rest/v1/rpc/*`). The database accepts a deletion request only from a session that a password sign-in created in the last 5 minutes, so an old or code-only session cannot ask for deletion. A deletion request signs the account out on every device.

**The purge.** With the scheduler running (section 5), accounts whose 30 days are over are erased within the hour: the first pass after the scheduler starts runs the purge, then once an hour. Everything the account owns goes with it, and everyone it was paired with gets a notice. Re-run `npm run db:seed` to bring Dante back. **FR-05a (erasing an account that stayed deactivated for a year) is not built**: it needs the SMS warning 30 days before, and there is no SMS channel yet. A deactivated account is never erased.

**Administrator.** Sign in as Jo Dela Cruz (0917 000 0009) or Mara Torres (0008), password `medify-demo`. The app opens on Accounts; Today and the other tabs are not reachable.

1. Accounts shows names, masked numbers (0917 *** 0001), the status and the registration date, with search and filters. Administrators are not listed. Administrators never see medicines, doses, supply, records or email.
2. "Deactivate" on Miguel: he is signed out everywhere and his sign-in shows the administrator message; Rosa's Alerts says his account isn't active. "Reactivate" lets him sign in again.
3. Self-deactivated accounts (Ana) can be deactivated by an administrator but only reactivated by the person. A deletion request has no administrator action.
4. Audit Log lists every administrator action with the time, the administrator and the account (an erased account shows as "Deleted account"). The app and ordinary database roles cannot change or delete it. Only the database owner can switch the guard off; the local verification scripts do, for their own test rows.

**Hosted project settings.** In the hosted project's Auth settings, turn **"Require current password when updating" ON** (`require_current_password = true` here) and leave **"Secure password change" OFF** (`secure_password_change = false`). The first makes the auth service check the current password whenever it can; the app also checks it with a fresh sign-in, because the auth service skips that check for a session that began with an SMS code. The second would require a code by SMS to change a password, and Medify cannot send SMS yet. After the SMS code at sign-up, the app signs in again with the password and ends the code-only session, so no account keeps a session that could change the password without the current one (accounts created before this keep theirs until they sign out).

Administrators are granted only by SQL run as `postgres` (the seed, or `insert into admins (account_id) values ('<id>')` in Studio). There is no way to become one from the app.

## 4. Demo data without Supabase

Set `EXPO_PUBLIC_DATA_SOURCE=mock` in `.env.local` (or remove the Supabase values) and restart Expo. Mock mode has no sign-in screens: "Rosa" is always signed in, and `/?scenario=morning|evening|empty|medicines|companions|record|admin` switches the demo day. `admin` signs in an administrator (Jo Dela Cruz) with 8 demo accounts and 5 audit rows; any other scenario brings Rosa back. `record` is the `medicines` day with four weeks of history for Record. `companions` adds an incoming request from Elena, a request to 0917 *** 0011, Elena's medicines under People you look out for, and an unread alert. Every scenario except `empty` has the same supply counts: Metformin 4, Amlodipine 42 and Paracetamol 20 (others not counted). Mock mode works only in development builds; a release build with no Supabase configuration shows "Medify cannot connect right now. Please update the app or try again later."

## 5. The scheduler (missed doses and companion alerts)

The server in `server/` marks doses missed, sends companion alerts and refill warnings, erases accounts whose deletion is due (hourly, the first run at start-up), and tops up every account's doses hourly. It needs the **service-role** key:

```bash
cp server/.env.example server/.env   # then set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY
npm run server:install
npm run dev --prefix server
```

`SUPABASE_URL` is `http://127.0.0.1:54321`; `SUPABASE_SERVICE_ROLE_KEY` is `SERVICE_ROLE_KEY` from `npx supabase@latest status`. Without the scheduler, Today still shows "Not confirmed in time" after grace, with no companion line (nothing was sent, so nothing is claimed).

## 6. Tests

On a fresh clone, run `npx expo start` once before `npx tsc --noEmit`: it writes the route types (`.expo/types/router.d.ts`) that the typecheck needs.

```bash
npx jest --coverage                 # unit tests (always mock data)
npm run server:test                 # scheduler tests
MEDIFY_INT=1 npm run test:int       # integration tests against the running local stack
```

The integration tests sign up 0917 000 0010, 0013, 0014, 0015, 0016, 0017, 0018 and 0019. The account suite also signs in as the seeded administrator 0917 000 0009 and needs `SUPABASE_SERVICE_ROLE_KEY` (it skips without it). To clean up a leftover account first, also set `SUPABASE_SERVICE_ROLE_KEY` in the shell for that run (never in `.env.local`).

> Testing two accounts in one browser: sign in with "Remember me" off in each tab (each tab keeps its own session). With "Remember me" on, tabs share one saved session, so the last sign-in applies to every tab.
