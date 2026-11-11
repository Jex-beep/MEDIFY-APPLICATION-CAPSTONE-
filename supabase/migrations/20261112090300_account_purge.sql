-- Medify — iteration 7, migration 4: the deletion purge (plan D7; C43, C49; FR-05, FR-06, NFR-21)
--
-- Erases accounts whose 30-day deletion period has passed. One call per account, each its own
-- transaction, so one failure never blocks the others. Idempotent: a second call answers 'gone'.
-- FR-05a (purging deactivated accounts after one year) is NOT built here (C43, deferred).
--
-- Lock order (no deadlocks with confirm_dose / issue_companion_alert, which lock a medication
-- before its doses): account_status row -> the account's medications (by id) -> its live
-- pairings (by id) -> the cascade.
--
-- An administrator account is never purged here (it-7 review): it is left out of the due list
-- and purge_account answers {purged: false, reason: 'admin'}.
--
-- Deletion notices are written with pairing_id = null (C49): notices.pairing_id cascades from
-- pairings, so a notice tied to the pairing would be erased together with it.

create or replace function find_due_account_purges(
  p_now   timestamptz default now(),
  p_limit int         default 25
)
returns setof uuid
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  -- A future p_now must never purge an account early.
  v_now timestamptz := least(coalesce(p_now, now()), now());
begin
  if p_limit is null or p_limit < 1 or p_limit > 100 then
    raise exception 'limit must be 1 to 100' using errcode = 'MDV01';
  end if;
  return query
    select s.account_id
      from account_status s
     where s.state = 'deletion_requested'
       and s.deletion_due_at <= v_now
       and not exists (select 1 from admins a where a.account_id = s.account_id)
     order by s.deletion_due_at, s.account_id
     limit p_limit;
end;
$$;

create or replace function purge_account(p_account uuid, p_now timestamptz default now())
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_now      timestamptz := least(coalesce(p_now, now()), now());
  v_row      account_status;
  v_name     text;
  v_notified int := 0;
  n          int;
begin
  -- 1. The account_status lock serialises the purge with a last-second cancel_my_deletion.
  select * into v_row from account_status where account_id = p_account for update;
  if not found then
    return jsonb_build_object('purged', false, 'reason', 'gone');
  end if;
  if v_row.state <> 'deletion_requested' or v_row.deletion_due_at > v_now then
    return jsonb_build_object('purged', false, 'reason', 'not_due');
  end if;
  if exists (select 1 from admins a where a.account_id = p_account) then
    return jsonb_build_object('purged', false, 'reason', 'admin');
  end if;

  -- 2. Medications next, in id order: the same medication -> dose order the dose RPCs use.
  perform 1 from medications where owner_id = p_account order by id for update;

  -- 3. FR-06 notices to everyone on the other side of a live pairing. Open views re-read first.
  select display_name into v_name from profiles where id = p_account;
  perform 1 from pairings p
   where (p.primary_user_id = p_account or p.companion_id = p_account)
     and p.status in ('active', 'paused')
   order by p.id
     for update;

  perform bump_pairing_signal(p.id) from pairings p
   where (p.primary_user_id = p_account or p.companion_id = p_account)
     and p.status in ('active', 'paused');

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

  -- 4. A count of erasures, with nothing that identifies the person.
  insert into account_purge_log (purged_at, reason) values (v_now, 'deletion_request');

  -- 5. The cascade removes the profile, status, medications, doses, supply, notices, devices,
  --    pairings both ways, alerts, signals, sync rows, the admins row and every session.
  delete from auth.users where id = p_account;

  return jsonb_build_object('purged', true, 'notified', v_notified);
end;
$$;

revoke all on function find_due_account_purges(timestamptz, int) from public, anon, authenticated;
revoke all on function purge_account(uuid, timestamptz)          from public, anon, authenticated;
grant execute on function find_due_account_purges(timestamptz, int) to service_role;
grant execute on function purge_account(uuid, timestamptz)          to service_role;
