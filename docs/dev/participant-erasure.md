# Erasing a participant's account on their request

The manuscript promises that when a participant asks for their account to be deleted, the researchers do it at once and skip the 30 days of FR-05 (pp. 121, 123; consent form p. 202: "If you ask for your account to be deleted during the session, the researchers will delete it immediately."). This page is how.

It is an operator command run with the deployment's credentials, not a button in the app. The in-app administrator (FR-05b) cannot do it, and an expert evaluator who holds that role in staging (p. 115) cannot either.

## When to use it

- A participant asks a researcher, during or after a session, for their account to be deleted.

## When not to use it

- **Never for a request made in the app** (My Account → Delete account). That request follows FR-05: the account is kept for 30 days so the person can change their mind, and the hourly purge erases it afterwards. Do not shorten it.
- Never on an administrator account. The command refuses it; remove the account from `admins` first, and only if that is really what was asked.
- Never to "clean up" test or demo accounts on the hosted project.

## What you need

- `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` of the deployment, either in `server/.env` (copied from `server/.env.example`) or in the environment of the shell or container. Only the researchers hold the service-role key. Never paste it into a chat, a document or the repository.
- The participant's mobile number, in any usual form (`09171234567`, `+639171234567`, `639171234567`).

## Before you erase

If the analysis plan needs that participant's dose timestamps (p. 121), take the de-identified extract **first**. Erasure removes the account and every record tied to it, and there is no undo.

## 1. Look the account up

On a computer with the repository:

```bash
npm run erase-account --prefix server -- --phone 09171234567
```

On the server host, inside the running container (the image includes the command):

```bash
docker compose -f deploy/compose.yaml exec server node scripts/erase-account.js --phone 09171234567
```

A look-up never erases anything. It prints:

```
Account found:
  Name:           Rosa Dela Cruz
  Number:         0917 *** 0001
  State:          active
  Live pairings:  1
  Account id:     a0000000-0000-4000-8000-000000000001
Read the name back to the participant. To erase this account now (this cannot be undone):
  npm run erase-account --prefix server -- --phone <the same number> --account a0000000-0000-4000-8000-000000000001 --operator "<your name>" --confirm ERASE
```

The full number is never printed. If no account matches: `No account has that number.` For an administrator: `This is an administrator account. It cannot be erased this way.` For a number that is not a Philippine mobile number: `That is not a Philippine mobile number.`

**Read the name back to the participant** and make sure it is their account. The state (`active`, `deactivated`, `deletion_requested` or `admin_deactivated`) does not matter: the account is erased in any state.

## 2. Erase it

Copy the printed line, put the same number back in, and give **your own name** as the operator. It is written to the log.

```bash
npm run erase-account --prefix server -- --phone 09171234567 --account a0000000-0000-4000-8000-000000000001 --operator "Juan Dela Paz" --confirm ERASE
```

In the container: `docker compose -f deploy/compose.yaml exec server node scripts/erase-account.js --phone ... --account ... --operator "..." --confirm ERASE`.

On success:

```
Erased. The account and every record tied to it are gone.
1 person was told the pairing has ended.
```

(`0 people were told ...` when the account had no live pairing.)

The command does nothing if anything is off:

| Message | Meaning |
|---|---|
| `To erase, give all of --account, --operator and --confirm ERASE.` (then the usage) | Some of the three were given, not all. Nothing was looked up or erased. |
| `--confirm must be exactly ERASE.` | The confirmation word was not `ERASE`. |
| `--account must be the id the look-up showed.` | The id is not an account id. |
| `Nothing was erased: that number does not belong to that account. Look it up again.` | The id and the number are of different people. |
| `Nothing was erased: that account no longer exists.` | It was already erased (by you, or by a purge). |
| `Nothing was erased: this is an administrator account. It cannot be erased this way.` | See "When not to use it". |
| `Nothing was erased: give your own name as --operator (1 to 80 characters).` | The operator name is blank or too long. |
| `The Medify server is missing required configuration: ...` | `SUPABASE_URL` or `SUPABASE_SERVICE_ROLE_KEY` is not set. |

Exit codes: 0 erased or found, 1 refused or not found, 2 bad arguments or missing configuration.

## What the other side sees

Everyone paired with the person is told, exactly as for any deleted account (FR-06):

- A companion of the erased person: "Rosa Dela Cruz's account has been deleted, so you will no longer get alerts for their doses."
- A person the erased account looked out for: "Miguel Santos's account has been deleted, so they are no longer your companion. You can ask someone else on Companions."

The pairing disappears from their Companions list. No medicine names are sent.

## The log

Each erasure writes one row to `account_purge_log` with the time, the reason `participant_request` and your name, and nothing that identifies the participant (NFR-21). To check (Supabase SQL editor, or the local database):

```sql
select purged_at, reason, operator from account_purge_log order by id desc limit 5;
```

Locally: `docker exec supabase_db_Medify psql -U postgres -d postgres -c "select purged_at, reason, operator from account_purge_log order by id desc limit 5;"`

## Trying it locally

On the local stack, with the service-role key from `npx supabase status` set in the shell for that run only, look up and erase a demo account (for example Rosa, `09170000001`), check the log, then `npm run db:seed` to bring the demo accounts back.
