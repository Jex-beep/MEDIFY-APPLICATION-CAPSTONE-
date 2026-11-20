-- Medify — iteration 15, migration 2: immediate erasure on a participant's request
-- (plan D3; FR-05, NFR-21; paper pp. 121, 123 and the consent form p. 202)
--
-- During the study the researchers erase a participant's account at once when asked, instead of
-- the 30-day FR-05 request. This is not an in-app administrator action (the FR-05b role has no
-- access to medication records, and an expert evaluator may hold it, p. 115): it is reachable
-- only with the deployment's service role, through server/scripts/erase-account.js.
--
-- Safety rules, each enforced here:
--   * The number given must be the account's verified number (guards against a wrong id).
--   * A named operator (1-80 characters) is required and is written to account_purge_log,
--     which still holds nothing that identifies the person (NFR-21). p. 122 logs the member who
--     carries out a deletion; this applies that to each erasure.
--   * An administrator is refused (remove the admins row first, as postgres).
--   * Any other state is erased: active, deactivated, admin-deactivated, deletion requested.
--   * A future p_now is clamped to now().
-- The erasure is the shared one (FR-06 notices to the other side of every live pairing, then
-- the cascade). Its body moves unchanged into erase_account_with_log, which also takes the
-- operator; erase_account_internal keeps its signature for the two scheduled purges.
-- Lock order is unchanged: account_status -> medications -> pairings -> cascade.

-- ---------------------------------------------------------------------------
-- The purge log: a third reason, and who carried it out
-- ---------------------------------------------------------------------------

alter table account_purge_log add column operator text;

alter table account_purge_log drop constraint account_purge_log_reason_check;
alter table account_purge_log add constraint account_purge_log_reason_check
  check (reason in ('deletion_request', 'deactivated_one_year', 'participant_request'));

alter table account_purge_log add constraint account_purge_log_operator_ck
  check ((reason = 'participant_request') = (operator is not null)
         and (operator is null or char_length(operator) between 1 and 80));

comment on column account_purge_log.operator is
  'The researcher who erased the account on the participant''s request; null for scheduled purges.';

-- ---------------------------------------------------------------------------
-- The shared erasure, now with the operator. Internal: the caller holds the account_status
-- row lock and has decided. Body otherwise identical to it-12 erase_account_internal.
-- ---------------------------------------------------------------------------

create or replace function erase_account_with_log(
  p_account  uuid,
  p_now      timestamptz,
  p_reason   text,
  p_operator text
)
returns int
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_name     text;
  v_notified int := 0;
  n          int;
begin
  -- Medications in id order: the same medication -> dose order the dose RPCs use.
  perform 1 from medications where owner_id = p_account order by id for update;

  -- FR-06 notices to everyone on the other side of a live pairing. Open views re-read first.
  select display_name into v_name from profiles where id = p_account;
  perform 1 from pairings p
   where (p.primary_user_id = p_account or p.companion_id = p_account)
     and p.status in ('active', 'paused')
   order by p.id
     for update;

  perform bump_pairing_signal(p.id) from pairings p
   where (p.primary_user_id = p_account or p.companion_id = p_account)
     and p.status in ('active', 'paused');

  -- pairing_id is null on purpose: a notice tied to the pairing would be erased with it.
  insert into notices (recipient_id, kind, pairing_id, payload)
  select p.companion_id, 'primary_deleted'::notice_kind, null,
         jsonb_build_object('primary_name', v_name)
    from pairings p
   where p.primary_user_id = p_account and p.status in ('active', 'paused')
     and p.companion_id is not null;
  get diagnostics n = row_count;
  v_notified := v_notified + n;

  insert into notices (recipient_id, kind, pairing_id, payload)
  select p.primary_user_id, 'companion_deleted'::notice_kind, null,
         jsonb_build_object('companion_name', v_name)
    from pairings p
   where p.companion_id = p_account and p.status in ('active', 'paused');
  get diagnostics n = row_count;
  v_notified := v_notified + n;

  -- A count of erasures, with nothing that identifies the person.
  insert into account_purge_log (purged_at, reason, operator) values (p_now, p_reason, p_operator);

  -- The cascade removes the profile, status, medications, doses, supply, notices, devices,
  -- pairings both ways, alerts, signals, sync rows, the warning row and every session.
  delete from auth.users where id = p_account;

  return v_notified;
end;
$$;

-- The two scheduled purges keep calling this; no operator.
create or replace function erase_account_internal(p_account uuid, p_now timestamptz, p_reason text)
returns int
language sql
security definer
set search_path = public, pg_temp
as $$
  select erase_account_with_log(p_account, p_now, p_reason, null);
$$;

-- ---------------------------------------------------------------------------
-- Look-up by number (service role). No medicine data; the number comes back masked.
-- ---------------------------------------------------------------------------

create or replace function find_account_for_erasure(p_phone text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_e164 text := normalize_ph_mobile(p_phone);
  v_id   uuid;
begin
  if v_e164 is null then
    raise exception 'not a Philippine mobile number' using errcode = 'MDV01';
  end if;
  select u.id into v_id from auth.users u
   where u.phone_confirmed_at is not null and normalize_ph_mobile(u.phone) = v_e164;
  if v_id is null then
    return jsonb_build_object('found', false);
  end if;
  return (
    select jsonb_build_object(
      'found',         true,
      'account_id',    p.id,
      'display_name',  p.display_name,
      'phone_masked',  mask_ph_phone(v_e164),
      'state',         s.state,
      'is_admin',      exists (select 1 from admins a where a.account_id = p.id),
      'live_pairings', (select count(*) from pairings pr
                         where (pr.primary_user_id = p.id or pr.companion_id = p.id)
                           and pr.status in ('active', 'paused')))
      from profiles p
      join account_status s on s.account_id = p.id
     where p.id = v_id);
end;
$$;

-- ---------------------------------------------------------------------------
-- The erasure (service role). Refusals write nothing.
-- ---------------------------------------------------------------------------

create or replace function erase_account_on_request(
  p_account  uuid,
  p_phone    text,
  p_operator text,
  p_now      timestamptz default now()
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_now      timestamptz := least(coalesce(p_now, now()), now());
  v_operator text        := btrim(p_operator);
  v_e164     text        := normalize_ph_mobile(p_phone);
begin
  if v_e164 is null then
    raise exception 'not a Philippine mobile number' using errcode = 'MDV01';
  end if;
  if v_operator is null or char_length(v_operator) not between 1 and 80 then
    return jsonb_build_object('erased', false, 'reason', 'operator_required');
  end if;

  -- The same lock the scheduled purges and a last-second cancel take.
  perform 1 from account_status where account_id = p_account for update;
  if not found then
    return jsonb_build_object('erased', false, 'reason', 'gone');
  end if;
  if not exists (select 1 from auth.users u
                  where u.id = p_account and u.phone_confirmed_at is not null
                    and normalize_ph_mobile(u.phone) = v_e164) then
    return jsonb_build_object('erased', false, 'reason', 'phone_mismatch');
  end if;
  if exists (select 1 from admins a where a.account_id = p_account) then
    return jsonb_build_object('erased', false, 'reason', 'admin');
  end if;

  return jsonb_build_object('erased', true,
    'notified', erase_account_with_log(p_account, v_now, 'participant_request', v_operator));
end;
$$;

revoke all on function erase_account_with_log(uuid, timestamptz, text, text)
  from public, anon, authenticated, service_role;
revoke all on function erase_account_internal(uuid, timestamptz, text)
  from public, anon, authenticated, service_role;
revoke all on function find_account_for_erasure(text)                          from public, anon, authenticated;
revoke all on function erase_account_on_request(uuid, text, text, timestamptz) from public, anon, authenticated;
grant execute on function find_account_for_erasure(text)                          to service_role;
grant execute on function erase_account_on_request(uuid, text, text, timestamptz) to service_role;
