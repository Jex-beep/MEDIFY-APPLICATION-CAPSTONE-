-- Medify — iteration 11: confirmations queued on the phone (NFR-12, plan D2 to D5)
--
-- record_dose_action records a confirm or skip that the phone may have held while offline.
--   * Idempotent: p_request_id is the phone's id for the action; the same id again is a replay
--     and changes nothing (ledger dose_action_requests, written in the same transaction).
--   * The recorded time is when the person tapped, measured with the phone's ELAPSED time
--     (p_sent_at - p_acted_at), so a wrong phone clock does not move it (D3).
--   * Every rule of confirm_dose / skip_dose is evaluated at that time, not at now().
--   * p_owner_id must be the caller: a phone never sends one account's queue under another.
--
-- New SQLSTATEs:
--   MDO03  the action belongs to another account than the caller (the phone keeps it)
--   MDT01  the action's time is out of bounds (clock went back, or older than the max age)
--   MDT02  the dose was changed on another device after the phone's action (conflict)

alter table system_timing
  add column offline_max_age_hours smallint not null default 72
    check (offline_max_age_hours between 1 and 336);

create table dose_action_requests (
  id                 uuid        primary key,     -- the phone's request id
  owner_id           uuid        not null references profiles (id) on delete cascade,
  dose_event_id      uuid        not null references dose_events (id) on delete cascade,
  action             text        not null check (action in ('confirm', 'skip')),
  acted_at           timestamptz not null,        -- the time recorded on the dose
  client_recorded_at timestamptz not null,        -- the phone's clock at the tap
  client_sent_at     timestamptz not null,        -- the phone's clock at the send
  received_at        timestamptz not null default now()
);
create index dose_action_requests_owner_idx on dose_action_requests (owner_id, received_at desc);
create index dose_action_requests_dose_idx on dose_action_requests (dose_event_id);

alter table dose_action_requests enable row level security;
revoke all on dose_action_requests from anon;
revoke insert, update, delete, truncate on dose_action_requests from authenticated;
create policy dose_action_requests_select_own on dose_action_requests
  for select to authenticated
  using (owner_id = auth.uid());

-- A confirmation of the same medicine whose guard covers p_at (an earlier one) or, when
-- p_include_later, a later confirmation that falls inside this dose's own guard from p_at.
-- The latest such one; no row when there is none.
create or replace function dose_guard_conflict_at(d dose_events, p_at timestamptz, p_include_later boolean)
returns table (logged_at timestamptz, guard_ends timestamptz)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select c.confirmed_at, c.confirmed_at + guard_interval_for(c.id)
    from dose_events c
   where c.medication_id = d.medication_id and c.status = 'confirmed' and c.id <> d.id
     and c.confirmed_at <= p_at
     and c.confirmed_at + guard_interval_for(c.id) > p_at
  union all
  select c.confirmed_at, c.confirmed_at + guard_interval_for(c.id)
    from dose_events c
   where c.medication_id = d.medication_id and c.status = 'confirmed' and c.id <> d.id
     and p_include_later
     and c.confirmed_at > p_at
     and c.confirmed_at < p_at + guard_interval_for(d.id)
   order by 1 desc
   limit 1;
$$;

-- The rules of confirm_dose, evaluated at p_at. Returns whether the confirmation is late.
create or replace function assert_confirmable_at(d dose_events, p_at timestamptz)
returns boolean
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_at    timestamptz;
  v_until timestamptz;
begin
  if d.status = 'confirmed' then
    raise exception 'already confirmed' using errcode = 'MDS02', detail = iso_utc(d.confirmed_at);
  end if;
  if d.status = 'skipped' then
    raise exception 'already skipped' using errcode = 'MDS01';
  end if;
  if p_at < dose_opens_at(d) then
    raise exception 'not open yet' using errcode = 'MDN01', hint = iso_utc(dose_opens_at(d));
  end if;
  if p_at >= dose_late_deadline(d) then
    raise exception 'too late' using errcode = 'MDL01';
  end if;
  select g.logged_at, g.guard_ends into v_at, v_until from dose_guard_conflict_at(d, p_at, true) g;
  if v_at is not null then
    raise exception 'already logged' using errcode = 'MDG01',
      detail = iso_utc(v_at), hint = iso_utc(v_until);
  end if;
  return d.withdrawn_at is null and p_at >= grace_deadline(d);
end;
$$;

-- The rules of skip_dose (it-3 D8: only while due), evaluated at p_at.
create or replace function assert_skippable_at(d dose_events, p_at timestamptz)
returns void
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_at    timestamptz;
  v_until timestamptz;
begin
  if d.status not in ('pending', 'missed') then
    raise exception 'cannot be skipped' using errcode = 'MDS01';
  end if;
  if p_at < dose_opens_at(d) then
    raise exception 'not open yet' using errcode = 'MDN01', hint = iso_utc(dose_opens_at(d));
  end if;
  if not (p_at < grace_deadline(d)
          or (d.withdrawn_at is not null and p_at < dose_late_deadline(d))) then
    raise exception 'cannot be skipped' using errcode = 'MDS01';
  end if;
  select g.logged_at, g.guard_ends into v_at, v_until
    from dose_guard_conflict_at(d, p_at, false) g;
  if v_at is not null then
    raise exception 'already logged' using errcode = 'MDG01',
      detail = iso_utc(v_at), hint = iso_utc(v_until);
  end if;
end;
$$;

create or replace function record_dose_action(
  p_request_id    uuid,
  p_dose_event_id uuid,
  p_action        text,
  p_acted_at      timestamptz,
  p_sent_at       timestamptz,
  p_owner_id      uuid,
  p_source        dose_source default 'mobile'
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid     uuid := auth.uid();
  d         dose_events;
  r         dose_action_requests;
  v_stopped timestamptz;
  v_elapsed interval;
  v_at      timestamptz;
  v_late    boolean;
  v_max     interval;
begin
  if v_uid is null then
    raise exception 'dose not found' using errcode = 'MDO01';
  end if;
  if p_request_id is null or p_dose_event_id is null or p_acted_at is null or p_sent_at is null
     or p_owner_id is null or p_action is null or p_action not in ('confirm', 'skip') then
    raise exception 'invalid action' using errcode = 'MDV01';
  end if;
  if p_owner_id <> v_uid then
    raise exception 'another account' using errcode = 'MDO03';
  end if;

  -- Lock order: medicine, then dose (as lock_dose_for_write and issue_companion_alert).
  select * into d from dose_events where id = p_dose_event_id and owner_id = v_uid;
  if not found then
    raise exception 'dose not found' using errcode = 'MDO01';
  end if;
  select m.stopped_at into v_stopped from medications m where m.id = d.medication_id for update;
  select * into d from dose_events where id = p_dose_event_id for update;

  -- Replay: the same action again changes nothing; any other use of the id is "not found".
  select * into r from dose_action_requests where id = p_request_id;
  if found then
    if r.owner_id <> v_uid or r.dose_event_id <> d.id or r.action <> p_action then
      raise exception 'dose not found' using errcode = 'MDO01';
    end if;
    return jsonb_build_object('dose_event_id', r.dose_event_id, 'action', r.action,
                              'acted_at', iso_utc(r.acted_at), 'replayed', true);
  end if;

  -- The tap's time from the phone's elapsed time (D3).
  select make_interval(hours => t.offline_max_age_hours) into v_max from system_timing t where t.id;
  v_elapsed := p_sent_at - p_acted_at;
  if v_elapsed < interval '-1 minute' or v_elapsed > v_max then
    raise exception 'time out of bounds' using errcode = 'MDT01';
  end if;
  v_at := now() - greatest(v_elapsed, interval '0');

  if v_stopped is not null and v_at >= v_stopped then
    raise exception 'medicine is stopped' using errcode = 'MDO02';
  end if;
  if d.withdrawn_at is not null and d.withdrawn_at > v_at then
    raise exception 'changed on another device' using errcode = 'MDT02';
  end if;

  if p_action = 'confirm' then
    v_late := assert_confirmable_at(d, v_at);
    update dose_events
       set status = 'confirmed', confirmed_at = v_at, confirmed_late = v_late,
           source = coalesce(p_source, 'mobile'), client_recorded_at = p_acted_at
     where id = d.id;
  else
    perform assert_skippable_at(d, v_at);
    update dose_events
       set status = 'skipped', skipped_at = v_at, client_recorded_at = p_acted_at
     where id = d.id;
  end if;

  insert into dose_action_requests (id, owner_id, dose_event_id, action, acted_at,
                                    client_recorded_at, client_sent_at)
  values (p_request_id, v_uid, d.id, p_action, v_at, p_acted_at, p_sent_at);

  return jsonb_build_object('dose_event_id', d.id, 'action', p_action,
                            'acted_at', iso_utc(v_at), 'replayed', false);
end;
$$;

comment on function record_dose_action(uuid, uuid, text, timestamptz, timestamptz, uuid, dose_source) is
  'Records a confirm or skip queued on the phone (NFR-12): idempotent by request id, at the time of the tap, with every dose rule evaluated at that time.';

-- FR-30c for every confirmation of an alerted dose, also one made in time that reached the
-- server after the alert (D5). Only pairings that were alerted hear about it. The payload says
-- when it reached Medify and whether it was recorded on the phone first.
create or replace function dose_events_late_notice()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.status = 'confirmed' and old.status in ('pending', 'missed') then
    insert into notices (recipient_id, kind, pairing_id, dose_event_id, payload)
    select p.companion_id, 'dose_confirmed_late', p.id, new.id,
           dose_notice_base(new, m) || jsonb_build_object(
             'confirmed_at',     iso_utc(new.confirmed_at),
             'received_at',      iso_utc(now()),
             'recorded_offline', now() - new.confirmed_at > interval '1 minute',
             'late',             new.confirmed_late)
      from late_notice_pairings(new.id) p
      join medications m on m.id = new.medication_id
    on conflict do nothing;
  end if;
  return null;
end;
$$;

revoke all on function dose_guard_conflict_at(dose_events, timestamptz, boolean) from public, anon, authenticated;
revoke all on function assert_confirmable_at(dose_events, timestamptz)  from public, anon, authenticated;
revoke all on function assert_skippable_at(dose_events, timestamptz)    from public, anon, authenticated;
revoke all on function dose_events_late_notice()                       from public, anon, authenticated;
revoke all on function record_dose_action(uuid, uuid, text, timestamptz, timestamptz, uuid, dose_source)
  from public, anon;
grant execute on function record_dose_action(uuid, uuid, text, timestamptz, timestamptz, uuid, dose_source)
  to authenticated;
