-- Medify — iteration 4, migration 2: pairing RPCs (plan D3, D4; D5 signals table)
--
-- Fixes C20 (respond_to_pairing matched the JWT email) and C21 (a decline set companion_id,
-- so the primary user saw the decliner's name: the name behind a number). Adds
-- invite_companion, my_pairings, and the pairing_signals table the RPCs bump.
--
-- leave_pairing writes a notice, so it lives in migration 3 with the notices table.
--
-- Custom SQLSTATEs added here:
--   MDA02  the caller's account is not active
--   MDP02  not a Philippine mobile number
--   MDP03  too many requests in 24 hours
--   MDP04  the caller's own number
--   MDP05  the number of the caller's current companion

-- ---------------------------------------------------------------------------
-- Live-update signals for companions (D5). The rows carry no data: a change of changed_at
-- tells the companion's app to re-read through the view-only RPCs.
-- ---------------------------------------------------------------------------

create table pairing_signals (
  pairing_id      uuid        primary key references pairings (id) on delete cascade,
  primary_user_id uuid        not null references profiles (id) on delete cascade,
  companion_id    uuid        not null references profiles (id) on delete cascade,
  changed_at      timestamptz not null default now()
);

create index pairing_signals_primary_idx on pairing_signals (primary_user_id);

alter table pairing_signals enable row level security;
revoke all on pairing_signals from anon;

create policy pairing_signals_select_companion on pairing_signals
  for select to authenticated
  using (companion_id = auth.uid());

-- One bump per transaction: now() is fixed within it, so the "changed_at < now()" filter
-- turns every later call into a no-op and bulk generation causes one realtime event. Only
-- active pairings are bumped, so a paused or ended companion learns nothing of activity.
create or replace function bump_pairing_signals(p_owner uuid)
returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  update pairing_signals s
     set changed_at = now()
   where s.primary_user_id = p_owner
     and s.changed_at < now()
     and exists (select 1 from pairings p where p.id = s.pairing_id and p.status = 'active');
$$;

-- A pairing's own status changed (pause, resume, end): bump that pairing whatever its status.
create or replace function bump_pairing_signal(p_pairing_id uuid)
returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  update pairing_signals set changed_at = now()
   where pairing_id = p_pairing_id and changed_at < now();
$$;

create or replace function is_account_active(p_account uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (select 1 from account_status s where s.account_id = p_account and s.state = 'active');
$$;

-- ---------------------------------------------------------------------------
-- invite_companion (D3). The answer is identical whether or not the number has an account:
-- auth.users is never looked up by the invited number.
-- ---------------------------------------------------------------------------

create or replace function invite_companion(p_phone text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_me    uuid := auth.uid();
  v_phone text;
  v_row   pairings;
begin
  if v_me is null or not is_account_active(v_me) then
    raise exception 'account not active' using errcode = 'MDA02';
  end if;
  v_phone := normalize_ph_mobile(p_phone);
  if v_phone is null then
    raise exception 'not a mobile number' using errcode = 'MDP02';
  end if;
  if v_phone = my_verified_phone() then
    raise exception 'own number' using errcode = 'MDP04';
  end if;
  if exists (
    select 1 from pairings p join profiles c on c.id = p.companion_id
     where p.primary_user_id = v_me and p.status in ('active', 'paused')
       and normalize_ph_mobile(c.contact_number) = v_phone) then
    raise exception 'already the companion' using errcode = 'MDP05';
  end if;

  -- Serialise this caller's invitations (the rate limit and the one-request rule).
  perform 1 from profiles where id = v_me for update;
  perform 1 from pairings where primary_user_id = v_me for update;

  if (select count(*) from pairings
       where primary_user_id = v_me and invited_phone is not null
         and invited_at > now() - interval '24 hours') >= 5 then
    raise exception 'too many requests' using errcode = 'MDP03';
  end if;

  -- The new request replaces any outstanding or expired one.
  update pairings
     set status = 'revoked', revoked_at = now(), ended_by = 'primary'
   where primary_user_id = v_me and status = 'invited';

  insert into pairings (primary_user_id, invited_phone, status)
  values (v_me, v_phone, 'invited')
  returning * into v_row;

  return jsonb_build_object(
    'id', v_row.id, 'invited_phone', v_row.invited_phone, 'invited_at', v_row.invited_at);
end;
$$;

-- ---------------------------------------------------------------------------
-- respond_to_pairing (replaces the it-3 body; internal, reached through accept / decline)
-- ---------------------------------------------------------------------------

create or replace function respond_to_pairing(p_id uuid, p_status pairing_status)
returns pairings
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_me  uuid := auth.uid();
  v_row pairings;
begin
  if v_me is null or p_status not in ('active', 'declined') then
    raise exception 'pairing not found' using errcode = 'MDP01';
  end if;

  select * into v_row from pairings
   where id = p_id
     and status = 'invited'
     and invited_at > now() - pairing_invite_ttl()
     and invited_phone = my_verified_phone()
     and primary_user_id <> v_me
   for update;
  -- A suspended primary user's requests are hidden, so they answer as not found.
  if not found or not is_account_active(v_row.primary_user_id) then
    raise exception 'pairing not found' using errcode = 'MDP01';
  end if;

  if p_status = 'declined' then
    update pairings
       set companion_id = v_me, status = 'declined', responded_at = now()
     where id = p_id
    returning * into v_row;
    return v_row;
  end if;

  if not is_account_active(v_me) then
    raise exception 'account not active' using errcode = 'MDA02';
  end if;

  -- Replacement on accept: the old companion keeps alerts until this moment, so coverage
  -- never has a gap (D2).
  perform 1 from pairings where primary_user_id = v_row.primary_user_id and id <> p_id for update;
  update pairings
     set status = 'revoked', revoked_at = now(), ended_by = 'replaced'
   where primary_user_id = v_row.primary_user_id and id <> p_id and status in ('active', 'paused');

  update pairings
     set companion_id = v_me, status = 'active', responded_at = now(), active_since = now()
   where id = p_id
  returning * into v_row;

  insert into pairing_signals (pairing_id, primary_user_id, companion_id)
  values (v_row.id, v_row.primary_user_id, v_me)
  on conflict (pairing_id) do nothing;
  return v_row;
end;
$$;

-- ---------------------------------------------------------------------------
-- set_pairing_status (replaces the it-3 body; primary user only, FR-24)
-- ---------------------------------------------------------------------------

create or replace function set_pairing_status(p_id uuid, p_status pairing_status)
returns pairings
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_row pairings;
begin
  select * into v_row from pairings
   where id = p_id and primary_user_id = auth.uid()
   for update;

  if not found or not (
       (v_row.status = 'active' and p_status = 'paused')
    or (v_row.status = 'paused' and p_status = 'active')
    or (v_row.status in ('invited', 'active', 'paused') and p_status = 'revoked')
  ) then
    raise exception 'pairing not found or change not allowed' using errcode = 'MDP01';
  end if;

  update pairings
     set status       = p_status,
         paused_at    = case when p_status = 'paused' then now()
                             when p_status = 'active' then null
                             else paused_at end,
         -- Doses whose grace ended while paused are never sent later (C17).
         active_since = case when p_status = 'active' then now() else active_since end,
         revoked_at   = case when p_status = 'revoked' then now() else revoked_at end,
         ended_by     = case when p_status = 'revoked' then 'primary' else ended_by end
   where id = p_id
  returning * into v_row;

  perform bump_pairing_signal(p_id);
  return v_row;
end;
$$;

-- ---------------------------------------------------------------------------
-- my_pairings (D4): what the caller may know, and nothing that enumerates numbers or names
-- ---------------------------------------------------------------------------

create or replace function my_pairings()
returns table (
  id                    uuid,
  role                  text,
  status                text,
  counterpart_name      text,
  invited_phone         text,
  invited_at            timestamptz,
  responded_at          timestamptz,
  paused_at             timestamptz,
  active_since          timestamptz,
  is_counterpart_active boolean
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  -- My companion (active or paused), with their name.
  select p.id, 'primary'::text, p.status::text, c.display_name, null::text,
         p.invited_at, p.responded_at, p.paused_at, p.active_since, is_account_active(p.companion_id)
    from pairings p
    join profiles c on c.id = p.companion_id
   where p.primary_user_id = auth.uid() and p.status in ('active', 'paused')
  union all
  -- My newest request: the number only, never a name, even after a decline (C21).
  select r.id, 'primary'::text,
         case when r.status = 'invited' and r.invited_at <= now() - pairing_invite_ttl()
              then 'expired' else r.status::text end,
         null::text, r.invited_phone, r.invited_at, r.responded_at, null::timestamptz,
         null::timestamptz, false
    from (select q.* from pairings q
           where q.primary_user_id = auth.uid() and q.invited_phone is not null
           order by q.invited_at desc, q.id desc
           limit 1) r
   where r.status = 'invited'
      or (r.status = 'declined' and r.responded_at > now() - interval '7 days')
  union all
  -- People I look out for.
  select p.id, 'companion'::text, p.status::text, o.display_name, null::text,
         p.invited_at, p.responded_at, p.paused_at, p.active_since, is_account_active(p.primary_user_id)
    from pairings p
    join profiles o on o.id = p.primary_user_id
   where p.companion_id = auth.uid() and p.status in ('active', 'paused')
  union all
  -- Requests addressed to my verified number.
  select p.id, 'invitee'::text, 'invited'::text, o.display_name, null::text,
         p.invited_at, null::timestamptz, null::timestamptz, null::timestamptz, true
    from pairings p
    join profiles o on o.id = p.primary_user_id
   where p.status = 'invited'
     and p.invited_at > now() - pairing_invite_ttl()
     and p.invited_phone = my_verified_phone()
     and p.primary_user_id <> auth.uid()
     and is_account_active(p.primary_user_id);
$$;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------

revoke all on function bump_pairing_signals(uuid)              from public, anon, authenticated;
revoke all on function bump_pairing_signal(uuid)               from public, anon, authenticated;
revoke all on function is_account_active(uuid)                 from public, anon, authenticated;
revoke all on function invite_companion(text)                  from public, anon;
revoke all on function respond_to_pairing(uuid, pairing_status) from public, anon, authenticated;
revoke all on function set_pairing_status(uuid, pairing_status) from public, anon;
revoke all on function my_pairings()                           from public, anon;

grant execute on function invite_companion(text)                  to authenticated;
grant execute on function set_pairing_status(uuid, pairing_status) to authenticated;
grant execute on function my_pairings()                           to authenticated;
