-- Medify — iteration 12, migration 1: retention of deactivated accounts, schema (plan D1-D3; FR-05a)
--
-- FR-05a: an account that stays deactivated is permanently purged one year after the date of
-- deactivation, and its holder is told by SMS thirty days before. This file adds what that
-- needs: the two periods (NFR-31), the date of deactivation, the record of the warning, and a
-- second purge reason. The functions are in the next migration.
--
-- The rule that makes this safe: no account is purged for being deactivated unless a warning
-- for THAT deactivation was accepted by the SMS gateway at least the warning period earlier.

-- ---------------------------------------------------------------------------
-- The two periods, with every other time-dependent constant (NFR-31)
-- ---------------------------------------------------------------------------

alter table system_timing
  add column deactivated_purge_months smallint not null default 12
    check (deactivated_purge_months between 1 and 120),
  add column purge_warning_days       smallint not null default 30
    check (purge_warning_days between 7 and 180);

comment on column system_timing.deactivated_purge_months is
  'FR-05a. A deactivated account is purged this many calendar months after it was deactivated.';
comment on column system_timing.purge_warning_days is
  'FR-05a. The SMS warning is sent this many days before the purge, and never fewer days pass between the two.';

-- ---------------------------------------------------------------------------
-- The date of deactivation
--
-- changed_at is not used for this: it is written by every state change and by hand in seeds.
-- deactivated_at is kept by a trigger, so it is set exactly while state = 'deactivated' and
-- starts again with every new deactivation. An administrator's deactivation is a different
-- state and has no date here: those accounts are never purged by this rule (D2).
-- ---------------------------------------------------------------------------

alter table account_status add column deactivated_at timestamptz;

-- Accounts already deactivated start their year now: later is the safe side of an erasure.
update account_status set deactivated_at = now() where state = 'deactivated';

alter table account_status add constraint account_status_deactivated_ck
  check ((state = 'deactivated') = (deactivated_at is not null));

comment on column account_status.deactivated_at is
  'FR-05a. When the account holder deactivated the account; null in every other state.';

create or replace function account_status_keep_deactivated_at()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.state = 'deactivated' then
    if tg_op = 'INSERT' or old.state is distinct from 'deactivated' then
      -- A value given in the same statement is kept (seeds and tests, run as the owner).
      new.deactivated_at := coalesce(new.deactivated_at, now());
    end if;
  else
    new.deactivated_at := null;
  end if;
  return new;
end;
$$;

create trigger account_status_deactivated_at
  before insert or update on account_status
  for each row execute function account_status_keep_deactivated_at();

revoke all on function account_status_keep_deactivated_at() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- The warning (one row per account, for its current deactivation)
--
-- keep_until is the last local day (the account's time zone) on which signing in still keeps
-- the account; it is the date the SMS states. purge_not_before is the start of the local day
-- after it, so the whole stated day is available.
-- ---------------------------------------------------------------------------

create table account_purge_warnings (
  account_id       uuid        primary key references profiles (id) on delete cascade,
  deactivated_at   timestamptz not null,
  keep_until       date        not null,
  purge_not_before timestamptz not null,
  claimed_at       timestamptz not null,
  attempts         int         not null default 1 check (attempts >= 1),
  sent_at          timestamptz,
  gateway_ref      text,
  constraint account_purge_warnings_sent_ck check (sent_at is null or sent_at >= claimed_at)
);

alter table account_purge_warnings enable row level security;
revoke all on account_purge_warnings from anon, authenticated;

comment on table account_purge_warnings is
  'FR-05a. The SMS warning for an account''s current deactivation. sent_at is set only when the SMS gateway accepted the message. No policies: only the scheduled server reads or writes it.';

-- ---------------------------------------------------------------------------
-- A second reason in the purge log (still no identifier of the person)
-- ---------------------------------------------------------------------------

alter table account_purge_log drop constraint account_purge_log_reason_check;
alter table account_purge_log add constraint account_purge_log_reason_check
  check (reason in ('deletion_request', 'deactivated_one_year'));
