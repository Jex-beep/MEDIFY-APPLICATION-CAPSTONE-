-- Medify — iteration 4, migration 1: pairing by mobile number (plan D1, D2)
--
-- Fixes C20 (invitations were matched against the email in the JWT, but accounts are
-- phone-only) and C14 (nothing stopped two live pairings for one primary user, which made
-- the scheduler's single-pairing lookup throw and silenced every alert).
--
-- Rules introduced here:
--   * An invitation names a Philippine mobile number in E.164 ("+639XXXXXXXXX").
--   * It is matched at read time against the caller's VERIFIED phone in auth.users, so a
--     person who signs up after the request was sent sees it as soon as their number is
--     confirmed. An unconfirmed phone matches nothing.
--   * One live companion (active or paused) and one outstanding request per primary user.
--   * Requests expire after pairing_invite_ttl().
--   * Every write goes through the RPCs in migration 2; there is no insert policy.

-- ---------------------------------------------------------------------------
-- Phone identity (D1)
-- ---------------------------------------------------------------------------

-- Same contract as src/lib/phone.ts normalizePhMobile(): strip spaces, dashes, dots and
-- brackets, accept 09…, 639… and +639…, and return "+639XXXXXXXXX" or null.
create or replace function normalize_ph_mobile(p text)
returns text
language sql
immutable
as $$
  select '+63' || (regexp_match(
    regexp_replace(coalesce(p, ''), '[[:space:]().-]', '', 'g'),
    '^(?:\+?63|0)(9[0-9]{9})$'))[1];
$$;

comment on function normalize_ph_mobile(text) is
  'Philippine mobile number to E.164, or null. Mirrors normalizePhMobile in src/lib/phone.ts.';

-- The caller's own number, only once GoTrue has confirmed it. Returns nothing about anyone else.
create or replace function my_verified_phone()
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select normalize_ph_mobile(u.phone)
    from auth.users u
   where u.id = auth.uid()
     and u.phone_confirmed_at is not null;
$$;

-- How long a request stays answerable.
create or replace function pairing_invite_ttl()
returns interval
language sql
immutable
as $$ select interval '14 days'; $$;

-- ---------------------------------------------------------------------------
-- Columns (D2)
-- ---------------------------------------------------------------------------

alter table pairings
  add column invited_phone text check (invited_phone ~ '^\+639[0-9]{9}$'),
  -- When alerts last (re)started for this pairing: accept or resume. A dose whose grace
  -- ended before it is never alerted, so consent is never applied retroactively (C17).
  add column active_since  timestamptz,
  add column ended_by      text check (ended_by in ('primary', 'companion', 'replaced'));

alter table pairings alter column invited_email drop not null;

alter table pairings
  add constraint pairings_invitee_ck check (invited_email is not null or invited_phone is not null);

-- ---------------------------------------------------------------------------
-- Cleanup before the uniqueness rules (defensive; only local data exists)
-- ---------------------------------------------------------------------------

-- Email invitations can never be accepted any more.
update pairings
   set status = 'revoked', revoked_at = now()
 where status = 'invited' and invited_phone is null;

-- Keep only the newest live pairing per primary user.
with ranked as (
  select id, row_number() over (
           partition by primary_user_id
           order by coalesce(responded_at, invited_at) desc, id desc) as rn
    from pairings
   where status in ('active', 'paused')
)
update pairings p
   set status = 'revoked', revoked_at = now(), ended_by = 'replaced'
  from ranked r
 where r.id = p.id and r.rn > 1;

-- Keep only the newest outstanding request per primary user.
with ranked as (
  select id, row_number() over (
           partition by primary_user_id order by invited_at desc, id desc) as rn
    from pairings
   where status = 'invited'
)
update pairings p
   set status = 'revoked', revoked_at = now(), ended_by = 'primary'
  from ranked r
 where r.id = p.id and r.rn > 1;

update pairings
   set active_since = coalesce(responded_at, invited_at)
 where status in ('active', 'paused') and active_since is null;

-- ---------------------------------------------------------------------------
-- One live companion, one outstanding request (D2)
-- ---------------------------------------------------------------------------

create unique index pairings_one_live_per_primary
  on pairings (primary_user_id) where status in ('active', 'paused');

create unique index pairings_one_invite_per_primary
  on pairings (primary_user_id) where status = 'invited';

-- The invitee lookup.
create index pairings_invited_phone_idx
  on pairings (invited_phone) where status = 'invited';

-- ---------------------------------------------------------------------------
-- Who invited whom never changes, for every role (replaces the it-3 trigger body)
-- ---------------------------------------------------------------------------

create or replace function pairings_pin_columns()
returns trigger
language plpgsql
as $$
begin
  if new.id is distinct from old.id
     or new.primary_user_id is distinct from old.primary_user_id
     or new.invited_email is distinct from old.invited_email
     or new.invited_phone is distinct from old.invited_phone
     or new.invited_at is distinct from old.invited_at then
    raise exception 'pairing identity columns cannot change'
      using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Policies (C20)
-- ---------------------------------------------------------------------------

-- Every write goes through invite_companion / respond_to_pairing / set_pairing_status /
-- leave_pairing.
drop policy if exists pairings_insert_as_primary on pairings;

-- Visible to the primary user, the companion, and the holder of the verified number an
-- unexpired request names.
drop policy if exists pairings_select_participant on pairings;
create policy pairings_select_participant on pairings
  for select to authenticated
  using (
    primary_user_id = auth.uid()
    or companion_id = auth.uid()
    or (status = 'invited'
        and invited_at > now() - pairing_invite_ttl()
        and invited_phone = my_verified_phone())
  );

-- v_pairing_contacts matched by email and showed a decliner's name to the primary user
-- (C21). my_pairings() (migration 2) replaces it.
drop view if exists v_pairing_contacts;

revoke all on function my_verified_phone() from public, anon;
grant execute on function my_verified_phone() to authenticated;
revoke all on function normalize_ph_mobile(text) from public, anon;
grant execute on function normalize_ph_mobile(text) to authenticated, service_role;
revoke all on function pairing_invite_ttl() from public, anon;
grant execute on function pairing_invite_ttl() to authenticated, service_role;
