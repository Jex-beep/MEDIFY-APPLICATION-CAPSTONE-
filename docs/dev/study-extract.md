# Taking the de-identified analysis extract

The manuscript says what leaves the server for the analysis (p. 122): "the dispatch and receipt timestamps, the alert delivery status, and the gateway acceptance status", with "a respondent identification code instead of an account identifier, and no names or mobile numbers", and "no medication name, dosage or schedule" (p. 120). It is taken "within seven days after the final testing session" and "before any account is deleted" (p. 121). This page is how.

It is an operator command run with the deployment's credentials. The columns are fixed by the database function `study_extract`, so the command cannot add one by mistake.

## What you need

- `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` of the deployment, in `server/.env` (copied from `server/.env.example`) or in the environment of the shell or container. Only the researchers hold the service-role key. Never paste it into a chat, a document or the repository.
- A **codes file**: a CSV with the header `phone,code` and one participant per line. The number may be in any usual form (`09171234567`, `0917 123 4567`, `+639171234567`); the code is 1 to 16 letters, digits, `-` or `_`, for example `P01`. No number or code may appear twice.

```
phone,code
0917 123 4567,P01
09179876543,P02
```

**The codes file is part of the key** that links a code to a person. Keep it with the key, out of the repository and away from the extract, and destroy it with the key (p. 123).

## Before the first session: keep the text records long enough

Finished text-message records are deleted after `sms_ledger_days` days (90 by default, iteration 16). A study that runs longer than about 80 days would lose its first sessions' gateway answers before the extract. Before the first session, either raise the setting on the deployment's database:

```sql
update system_timing set sms_ledger_days = 365;
```

or take an extract after each session (each to a new file). Set it back to 90 when the study's extracts are taken.

## Take the extract

On a computer with the repository:

```bash
npm run study-extract --prefix server -- --codes <codes.csv> --out <extract.csv>
```

On the server host, inside the running container (the image includes the command; the codes file must be readable inside the container, and the output is written there):

```bash
docker compose -f deploy/compose.yaml exec server node scripts/study-extract.js --codes <codes.csv> --out <extract.csv>
```

It prints the number of rows and any code with no account, never a number:

```
Wrote 24 rows to extract.csv.
No account for these codes: P07
```

`--out` must be a new file: the command never overwrites one. The file is created readable by its owner only (on Linux and macOS).

Take it **before any account is erased** (p. 121): erasure (`docs/dev/participant-erasure.md`) and the 30-day deletion remove every record of the account, including its texts.

## What is in it

One row per text message whose recipient is in the codes file, oldest first. Accounts not in the file (the researchers' own, demo accounts) are left out. The columns, in order:

| Column | Meaning |
|---|---|
| `message_kind` | `due_prompt`, `companion_alert`, `alert_followup` or `pairing_notice` |
| `notice_kind` | for a pairing notice only: which one (`primary_suspended`, `primary_resumed`, `companion_suspended`, `companion_resumed`, `companion_left`, `primary_deleted`, `companion_deleted`) |
| `respondent_code` | the code of the person the text went to |
| `subject_code` | alerts and follow-ups: the code of the person whose dose it is (empty if not in the file) |
| `stage`, `unverified` | alerts: stage 1 or 2, and whether the dose could not be verified |
| `queued_at` | when the text was queued (dispatch side) |
| `handed_off_at` | when the gateway answered |
| `seconds_to_hand_off` | seconds from when the text was due to hand-off (NFR-06, NFR-09); the due time itself is left out, as it is the schedule |
| `gateway_status` | `queued`, `sending`, `accepted`, `not_accepted`, `failed` or `cancelled` |
| `cancel_reason` | why a cancelled text was not sent (see `docs/dev/local-backend.md`, "Text messages") |
| `attempts` | hand-off attempts |
| `alert_dispatched_at`, `alert_delivery_status` | alerts: when the in-app alert was dispatched, and its delivery status |
| `read_in_app_at` | when the recipient opened the notice in the app (receipt) |

Never in it: an account id, a name, a mobile number, a dose time, a medicine or dosage, the message text, the gateway's name or reference, or its error text (which can quote the number).

## If it refuses

| Message | What to do |
|---|---|
| `... already exists. Choose a new file name.` | Give a new `--out` file. |
| `The codes file must start with the header line "phone,code".` | Fix the first line. |
| `The codes file has a bad entry on line N ...` | That line needs exactly a number and a code. |
| `the codes file was refused: an entry has an invalid number` | A number is not a Philippine mobile number. |
| `the codes file was refused: a code must be 1 to 16 letters, digits, - or _` | Fix the code. |
| `the codes file was refused: a number or a code is listed twice` | Remove the repeat. |
| `the codes file was refused: codes must be a list of 1 to 500 entries` | Split a longer list into several files and extracts. |

Exit status: 0 written, 1 refused or error (nothing written), 2 bad arguments.
