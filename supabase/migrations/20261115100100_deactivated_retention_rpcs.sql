-- Medify — iteration 12, migration 2: retention of deactivated accounts, functions (plan D4-D6; FR-05a, FR-06)
--
-- Called only by the scheduled server (service role), in this order every hour:
--   find_due_purge_warnings -> claim_purge_warning -> (SMS gateway) -> record_purge_warning_sent
--   find_due_deactivated_purges -> purge_deactivated_account
--
-- Safety rules, each enforced here and not in the server:
--   * Only state = 'deactivated' (the holder's own deactivation). Never an administrator's
--     account, never an account an administrator deactivated.
--   * No purge without a warning for this same deactivation that the gateway accepted, and
--     never sooner than purge_warning_days after it, nor before the date the SMS stated.
--   * A future p_now is clamped to now(), so nothing is warned or purged early.
--   * The account_status row lock serialises all of this with reactivate_my_account: a
--     sign-in that reactivates first wins, and the purge then answers 'not_due'.
--
-- The erasure itself is the it-7 one, moved unchanged into erase_account_internal so that both
-- purges share it. Lock order is unchanged: account_status -> medications -> pairings -> cascade.

-- ---------------------------------------------------------------------------
-- The shared erasure. Internal: the caller holds the account_status row lock and has decided.
-- ---------------------------------------------------------------------------

create or replace function erase_account_internal(p_account uuid, p_now timestamptz, p_reason text)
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
  insert into account_purge_log (purged_at, reason) values (p_now, p_reason);

  -- The cascade removes the profile, status, medications, doses, supply, notices, devices,
  -- pairings both ways, alerts, signals, sync rows, the warning row and every session.
  delete from auth.users where id = p_account;

  return v_notified;
end;
$$;

-- The deletion purge (FR-05), behaviour unchanged from it-7.
create or replace function purge_account(p_account uuid, p_now timestamptz default now())
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_now timestamptz := least(coalesce(p_now, now()), now());
  v_row account_status;
begin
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
  return jsonb_build_object('purged', true,
    'notified', erase_account_internal(p_account, v_now, 'deletion_request'));
end;
$$;

-- ---------------------------------------------------------------------------
-- The periods, read once per call
-- ---------------------------------------------------------------------------

create or replace function deactivated_purge_after()
returns interval language sql stable set search_path = public, pg_temp as $$
  select make_interval(months => t.deactivated_purge_months) from system_timing t where t.id;
$$;

create or replace function purge_warning_lead()
returns interval language sql stable set search_path = public, pg_temp as $$
  select make_interval(days => t.purge_warning_days) from system_timing t where t.id;
$$;

-- ---------------------------------------------------------------------------
-- Warnings
-- ---------------------------------------------------------------------------

-- Deactivated accounts whose warning is due and has neither been accepted nor tried within
-- the last hour. An account with no number cannot be warned, so it is never listed (or purged).
create or replace function find_due_purge_warnings(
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
  v_now timestamptz := least(coalesce(p_now, now()), now());
begin
  if p_limit is null or p_limit < 1 or p_limit > 100 then
    raise exception 'limit must be 1 to 100' using errcode = 'MDV01';
  end if;
  return query
    select s.account_id
      from account_status s
      join profiles p on p.id = s.account_id
     where s.state = 'deactivated'
       and s.deactivated_at + deactivated_purge_after() - purge_warning_lead() <= v_now
       and nullif(btrim(coalesce(p.contact_number, '')), '') is not null
       and not exists (select 1 from admins a where a.account_id = s.account_id)
       and not exists (
         select 1 from account_purge_warnings w
          where w.account_id = s.account_id
            and w.deactivated_at = s.deactivated_at
            and (w.sent_at is not null or w.claimed_at > v_now - interval '1 hour'))
     order by s.deactivated_at, s.account_id
     limit p_limit;
end;
$$;

-- Takes the warning for sending and fixes the date it will state. The date is the later of
-- "one year after deactivation" and "the warning period from now", as a local day in the
-- account's time zone; the purge may not happen before the day after it begins.
create or replace function claim_purge_warning(p_account uuid, p_now timestamptz default now())
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_now     timestamptz := least(coalesce(p_now, now()), now());
  v_row     account_status;
  v_phone   text;
  v_tz      text;
  v_warn    account_purge_warnings;
  v_nominal timestamptz;
  v_keep    date;
begin
  select * into v_row from account_status where account_id = p_account for update;
  if not found then
    return jsonb_build_object('claimed', false, 'reason', 'gone');
  end if;
  if v_row.state <> 'deactivated' then
    return jsonb_build_object('claimed', false, 'reason', 'not_deactivated');
  end if;
  if exists (select 1 from admins a where a.account_id = p_account) then
    return jsonb_build_object('claimed', false, 'reason', 'admin');
  end if;
  if v_row.deactivated_at + deactivated_purge_after() - purge_warning_lead() > v_now then
    return jsonb_build_object('claimed', false, 'reason', 'not_due');
  end if;

  select nullif(btrim(coalesce(p.contact_number, '')), ''), p.timezone
    into v_phone, v_tz
    from profiles p where p.id = p_account;
  if v_phone is null then
    return jsonb_build_object('claimed', false, 'reason', 'no_phone');
  end if;
  if not exists (select 1 from pg_timezone_names where name = v_tz) then
    v_tz := 'Asia/Manila';
  end if;

  select * into v_warn from account_purge_warnings where account_id = p_account;
  if found and v_warn.deactivated_at = v_row.deactivated_at then
    if v_warn.sent_at is not null then
      return jsonb_build_object('claimed', false, 'reason', 'already_sent');
    end if;
    if v_warn.claimed_at > v_now - interval '1 hour' then
      return jsonb_build_object('claimed', false, 'reason', 'in_progress');
    end if;
  end if;

  v_nominal := greatest(v_row.deactivated_at + deactivated_purge_after(), v_now + purge_warning_lead());
  v_keep    := (v_nominal at time zone v_tz)::date;

  insert into account_purge_warnings as w
    (account_id, deactivated_at, keep_until, purge_not_before, claimed_at)
  values
    (p_account, v_row.deactivated_at, v_keep, ((v_keep + 1)::timestamp at time zone v_tz), v_now)
  on conflict (account_id) do update
    set attempts         = case when w.deactivated_at = excluded.deactivated_at then w.attempts + 1 else 1 end,
        deactivated_at   = excluded.deactivated_at,
        keep_until       = excluded.keep_until,
        purge_not_before = excluded.purge_not_before,
        claimed_at       = excluded.claimed_at,
        sent_at          = null,
        gateway_ref      = null;

  return jsonb_build_object(
    'claimed', true,
    'phone', v_phone,
    'keep_until', to_char(v_keep, 'YYYY-MM-DD'),
    'deactivated_at', v_row.deactivated_at);
end;
$$;

-- Records that the gateway accepted the warning. Only for the deactivation it was claimed for:
-- if the person reactivated (or deactivated again) in between, nothing is recorded.
create or replace function record_purge_warning_sent(
  p_account        uuid,
  p_deactivated_at timestamptz,
  p_gateway_ref    text,
  p_now            timestamptz default now()
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_now timestamptz := least(coalesce(p_now, now()), now());
  v_row account_status;
  n     int;
begin
  select * into v_row from account_status where account_id = p_account for update;
  if not found then
    return jsonb_build_object('recorded', false, 'reason', 'gone');
  end if;
  if v_row.state <> 'deactivated' or v_row.deactivated_at is distinct from p_deactivated_at then
    return jsonb_build_object('recorded', false, 'reason', 'stale');
  end if;

  update account_purge_warnings
     set sent_at = greatest(v_now, claimed_at),
         gateway_ref = nullif(left(btrim(coalesce(p_gateway_ref, '')), 200), '')
   where account_id = p_account
     and deactivated_at = p_deactivated_at
     and sent_at is null;
  get diagnostics n = row_count;
  if n = 0 then
    return jsonb_build_object('recorded', false, 'reason', 'not_claimed');
  end if;
  return jsonb_build_object('recorded', true);
end;
$$;

-- ---------------------------------------------------------------------------
-- The purge of deactivated accounts
-- ---------------------------------------------------------------------------

-- True when p_account may be purged at p_now for having stayed deactivated. One definition,
-- used by the list and re-checked under the lock by the purge.
create or replace function deactivated_purge_is_due(p_account uuid, p_now timestamptz)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
      from account_status s
      join account_purge_warnings w
        on w.account_id = s.account_id and w.deactivated_at = s.deactivated_at
     where s.account_id = p_account
       and s.state = 'deactivated'
       and s.deactivated_at + deactivated_purge_after() <= p_now
       and w.sent_at is not null
       and w.sent_at + purge_warning_lead() <= p_now
       and w.purge_not_before <= p_now
       and not exists (select 1 from admins a where a.account_id = s.account_id));
$$;

create or replace function find_due_deactivated_purges(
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
  v_now timestamptz := least(coalesce(p_now, now()), now());
begin
  if p_limit is null or p_limit < 1 or p_limit > 100 then
    raise exception 'limit must be 1 to 100' using errcode = 'MDV01';
  end if;
  return query
    select s.account_id
      from account_status s
     where s.state = 'deactivated'
       and deactivated_purge_is_due(s.account_id, v_now)
     order by s.deactivated_at, s.account_id
     limit p_limit;
end;
$$;

create or replace function purge_deactivated_account(p_account uuid, p_now timestamptz default now())
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_now timestamptz := least(coalesce(p_now, now()), now());
  v_row account_status;
begin
  -- The lock serialises the purge with a last-second reactivate_my_account.
  select * into v_row from account_status where account_id = p_account for update;
  if not found then
    return jsonb_build_object('purged', false, 'reason', 'gone');
  end if;
  if exists (select 1 from admins a where a.account_id = p_account) then
    return jsonb_build_object('purged', false, 'reason', 'admin');
  end if;
  if not deactivated_purge_is_due(p_account, v_now) then
    return jsonb_build_object('purged', false, 'reason', 'not_due');
  end if;
  return jsonb_build_object('purged', true,
    'notified', erase_account_internal(p_account, v_now, 'deactivated_one_year'));
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants: the scheduled server only. The helpers are not callable by anyone.
-- ---------------------------------------------------------------------------

revoke all on function erase_account_internal(uuid, timestamptz, text)          from public, anon, authenticated, service_role;
revoke all on function deactivated_purge_after()                                from public, anon, authenticated;
revoke all on function purge_warning_lead()                                     from public, anon, authenticated;
revoke all on function deactivated_purge_is_due(uuid, timestamptz)              from public, anon, authenticated, service_role;
revoke all on function purge_account(uuid, timestamptz)                         from public, anon, authenticated;
revoke all on function find_due_purge_warnings(timestamptz, int)                from public, anon, authenticated;
revoke all on function claim_purge_warning(uuid, timestamptz)                   from public, anon, authenticated;
revoke all on function record_purge_warning_sent(uuid, timestamptz, text, timestamptz) from public, anon, authenticated;
revoke all on function find_due_deactivated_purges(timestamptz, int)            from public, anon, authenticated;
revoke all on function purge_deactivated_account(uuid, timestamptz)             from public, anon, authenticated;

grant execute on function purge_account(uuid, timestamptz)                      to service_role;
grant execute on function find_due_purge_warnings(timestamptz, int)             to service_role;
grant execute on function claim_purge_warning(uuid, timestamptz)                to service_role;
grant execute on function record_purge_warning_sent(uuid, timestamptz, text, timestamptz) to service_role;
grant execute on function find_due_deactivated_purges(timestamptz, int)         to service_role;
grant execute on function purge_deactivated_account(uuid, timestamptz)          to service_role;
