-- Medify — iteration 7, migration 1: account and administrator schema (plan D1; C47, C49, C51)
--
-- New notice kinds for FR-06 deletion notices, the admin action enum, an optional profile
-- email (FR-03), the admins table, the append-only admin audit log and the purge log.
--
-- The two notice_kind values added here are NOT used in this file: a new enum value cannot be
-- used in the transaction that adds it. Functions that write them live in later migrations.
--
-- Custom SQLSTATEs added here:
--   MDX01  the admin audit log is append-only

alter type notice_kind add value if not exists 'primary_deleted';
alter type notice_kind add value if not exists 'companion_deleted';

create type admin_action as enum ('deactivate_account', 'reactivate_account');

-- ---------------------------------------------------------------------------
-- Profile email (FR-03, C47)
-- ---------------------------------------------------------------------------

alter table profiles add column email text;
alter table profiles add constraint profiles_email_ck check (
  email is null or (
    length(email) <= 254
    and email = lower(email)
    and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'
  )
);

comment on column profiles.email is
  'FR-03 optional; never used for sign-in, prompts or alerts.';

-- ---------------------------------------------------------------------------
-- Administrators (D1). Granted only by SQL run as postgres (seed or operator): there is no
-- write policy and no write RPC, so no one can promote themselves, and it is not a JWT claim.
-- ---------------------------------------------------------------------------

create table admins (
  account_id uuid        primary key references profiles (id) on delete cascade,
  granted_at timestamptz not null default now(),
  note       text
);

alter table admins enable row level security;
revoke all on admins from anon, authenticated;
grant select on admins to authenticated;

create policy admins_select_own on admins
  for select to authenticated
  using (account_id = auth.uid());

comment on table admins is
  'Administrator accounts (FR-05b). Written only by postgres; each admin may read only their own row.';

-- ---------------------------------------------------------------------------
-- Admin audit log (D1). No foreign keys on purpose: a purge must not cascade into the log, and
-- a purged account then shows as "Deleted account" (no name is stored here).
-- ---------------------------------------------------------------------------

create table admin_audit_log (
  id         uuid         primary key default gen_random_uuid(),
  created_at timestamptz  not null default now(),
  admin_id   uuid         not null,
  action     admin_action not null,
  account_id uuid         not null
);

create index admin_audit_log_created_idx on admin_audit_log (created_at desc);

alter table admin_audit_log enable row level security;
revoke all on admin_audit_log from anon, authenticated;

comment on table admin_audit_log is
  'FR-05c. Append-only: every update, delete and truncate raises MDX01. Ids only, no names.';

create or replace function admin_audit_log_immutable()
returns trigger
language plpgsql
as $$
begin
  raise exception 'admin audit log is append-only' using errcode = 'MDX01';
end;
$$;

create trigger admin_audit_log_no_change
  before update or delete on admin_audit_log
  for each row execute function admin_audit_log_immutable();

create trigger admin_audit_log_no_truncate
  before truncate on admin_audit_log
  for each statement execute function admin_audit_log_immutable();

revoke all on function admin_audit_log_immutable() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Purge log (D7). Holds no account id or name: the person has been erased (NFR-21).
-- ---------------------------------------------------------------------------

create table account_purge_log (
  id        bigint      generated always as identity primary key,
  purged_at timestamptz not null,
  reason    text        not null check (reason in ('deletion_request'))
);

alter table account_purge_log enable row level security;
revoke all on account_purge_log from anon, authenticated;

comment on table account_purge_log is
  'FR-05 / NFR-21. One row per erased account, with no identifier of the person.';
