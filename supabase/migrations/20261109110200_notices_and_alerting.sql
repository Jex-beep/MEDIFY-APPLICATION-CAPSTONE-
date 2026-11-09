-- Medify — iteration 4, migration 3: notices and alerting (plan D3 leave, D6, D7, D8, D9, D10)
--
-- Fixes C13 (alerts left out the medicine and dose), C15 (Today claimed "your companion was
-- told" when the push had failed), C16 (a dose confirmed between the scheduler's read and
-- its insert still alerted), C17 (alerts about doses missed before consent), C18 (web users
-- always looked unsynced), C19 (companions had no read path to alerts), C23 (no FR-30c
-- notice) and C24 (inactive companions were "told"; no FR-06 notices).
--
-- An alerts row now exists only together with the in-app notice that delivers it, in the
-- same transaction, so alerts.delivery_status = 'sent' means "notice written".
-- Notices are immutable apart from read_at. Push / SMS (iteration 5) add delivery rows.

create type notice_kind as enum (
  'dose_not_confirmed', 'dose_confirmed_late', 'primary_suspended', 'primary_resumed',
  'companion_suspended', 'companion_resumed', 'companion_left'
);

create table notices (
  id            uuid        primary key default gen_random_uuid(),
  recipient_id  uuid        not null references profiles (id) on delete cascade,
  kind          notice_kind not null,
  -- The primary user deletes their account -> their data leaves the companion's inbox (FR-05).
  pairing_id    uuid        references pairings (id) on delete cascade,
  alert_id      uuid        references alerts (id) on delete cascade,
  dose_event_id uuid        references dose_events (id) on delete cascade,
  payload       jsonb       not null check (jsonb_typeof(payload) = 'object'),
  created_at    timestamptz not null default now(),
  read_at       timestamptz
);

create unique index notices_alert_uq on notices (alert_id) where alert_id is not null;
create unique index notices_late_uq on notices (dose_event_id, recipient_id)
  where kind = 'dose_confirmed_late';
create index notices_recipient_idx on notices (recipient_id, created_at desc);

alter table notices enable row level security;
revoke all on notices from anon;
create policy notices_select_own on notices
  for select to authenticated
  using (recipient_id = auth.uid());

comment on table notices is
  'In-app companion inbox (FR-32-34, FR-06). The payload is the only data a companion receives about a dose (NFR-18).';

comment on column medications.disclose_name_in_alerts is
  'Deprecated (iteration 4, C13): ignored. Alerts always name the medicine and its dose (FR-34).';

create or replace function mark_notices_read(p_ids uuid[])
returns int
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  n int;
begin
  if p_ids is null or cardinality(p_ids) = 0 then
    return 0;
  end if;
  if cardinality(p_ids) > 100 then
    raise exception 'too many ids' using errcode = 'MDV01';
  end if;
  update notices
     set read_at = coalesce(read_at, now())
   where recipient_id = auth.uid() and id = any (p_ids) and read_at is null;
  get diagnostics n = row_count;
  return n;
end;
$$;

-- ---------------------------------------------------------------------------
-- leave_pairing (D3): a companion steps back; the primary user is told
-- ---------------------------------------------------------------------------

create or replace function leave_pairing(p_id uuid)
returns pairings
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_row pairings;
begin
  select * into v_row from pairings
   where id = p_id and companion_id = auth.uid() and status in ('active', 'paused')
   for update;
  if not found then
    raise exception 'pairing not found' using errcode = 'MDP01';
  end if;

  update pairings
     set status = 'revoked', revoked_at = now(), ended_by = 'companion'
   where id = p_id
  returning * into v_row;

  insert into notices (recipient_id, kind, pairing_id, payload)
  select v_row.primary_user_id, 'companion_left', v_row.id,
         jsonb_build_object('companion_name', c.display_name)
    from profiles c where c.id = v_row.companion_id;

  perform bump_pairing_signal(p_id);
  return v_row;
end;
$$;

-- ---------------------------------------------------------------------------
-- Sync heartbeat (D9, C18)
-- ---------------------------------------------------------------------------

create table account_sync (
  account_id     uuid        primary key references profiles (id) on delete cascade,
  last_synced_at timestamptz not null
);

alter table account_sync enable row level security;
revoke all on account_sync from anon;
create policy account_sync_select_own on account_sync
  for select to authenticated
  using (account_id = auth.uid());

create or replace function record_sync()
returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  insert into account_sync (account_id, last_synced_at)
  select auth.uid(), now() where auth.uid() is not null
  on conflict (account_id) do update set last_synced_at = excluded.last_synced_at;
$$;

-- ---------------------------------------------------------------------------
-- Issuing a companion alert (D7). Service role only.
-- ---------------------------------------------------------------------------

create or replace function dose_notice_base(d dose_events, m medications)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'primary_name',    (select p.display_name from profiles p where p.id = d.owner_id),
    'medication_name', m.name,
    'dosage',          coalesce(d.dosage, m.dosage),
    'scheduled_for',   iso_utc(d.scheduled_for),
    'schedule_kind',   d.schedule_kind,
    'window_name',     d.window_name);
$$;

create or replace function issue_companion_alert(
  p_dose_event_id uuid,
  p_stage         int,
  p_unverified    boolean,
  p_now           timestamptz default now()
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_med     uuid;
  m         medications;
  d         dose_events;
  v_pair    pairings;
  v_grace   timestamptz;
  v_alert   uuid;
  v_notice  uuid;
  v_payload jsonb;
begin
  if p_stage not in (1, 2) then
    raise exception 'stage must be 1 or 2' using errcode = 'MDV01';
  end if;

  select medication_id into v_med from dose_events where id = p_dose_event_id;
  if not found then
    return jsonb_build_object('issued', false, 'reason', 'resolved');
  end if;
  -- Lock order: medication, then dose. The same order as confirm_dose (lock_dose_for_write),
  -- so a confirmation and an alert for one dose serialise and cannot deadlock (C16).
  select * into m from medications where id = v_med for update;
  select * into d from dose_events where id = p_dose_event_id for update;

  if d.status not in ('pending', 'missed') or d.withdrawn_at is not null then
    return jsonb_build_object('issued', false, 'reason', 'resolved');
  end if;
  if not is_account_active(d.owner_id) then
    return jsonb_build_object('issued', false, 'reason', 'owner_inactive');
  end if;
  v_grace := grace_deadline(d);
  if p_now < v_grace or (p_stage = 2 and p_now < v_grace
       + make_interval(mins => (select t.escalation_minutes from system_timing t where t.id))) then
    return jsonb_build_object('issued', false, 'reason', 'not_due');
  end if;

  -- The one live, active pairing with an active companion account (C14, C24).
  select p.* into v_pair from pairings p
   where p.primary_user_id = d.owner_id and p.status = 'active'
     and is_account_active(p.companion_id);
  if not found then
    return jsonb_build_object('issued', false, 'reason', 'no_companion');
  end if;
  if v_pair.active_since > v_grace then
    return jsonb_build_object('issued', false, 'reason', 'before_pairing');
  end if;
  -- FR-33: the escalation goes to the same companion as the first alert.
  if p_stage = 2 and not exists (
       select 1 from alerts a where a.dose_event_id = d.id and a.stage = 1 and a.pairing_id = v_pair.id) then
    return jsonb_build_object('issued', false, 'reason', 'different_companion');
  end if;

  insert into alerts (dose_event_id, pairing_id, primary_user_id, stage, dispatched_at,
                      delivery_status, was_unverified, disclosed_medication_name)
  values (d.id, v_pair.id, d.owner_id, p_stage, p_now, 'sent', coalesce(p_unverified, false), true)
  on conflict (dose_event_id, stage) do nothing
  returning id into v_alert;
  if v_alert is null then
    return jsonb_build_object('issued', false, 'reason', 'already_sent');
  end if;

  -- Exactly the FR-34 fields plus the stage and the unverified flag. No form, no priority.
  v_payload := dose_notice_base(d, m)
    || jsonb_build_object('stage', p_stage, 'unverified', coalesce(p_unverified, false));
  insert into notices (recipient_id, kind, pairing_id, alert_id, dose_event_id, payload, created_at)
  values (v_pair.companion_id, 'dose_not_confirmed', v_pair.id, v_alert, d.id, v_payload, p_now)
  returning id into v_notice;

  return jsonb_build_object('issued', true, 'alert_id', v_alert, 'notice_id', v_notice,
                            'companion_id', v_pair.companion_id, 'payload', v_payload);
end;
$$;

-- ---------------------------------------------------------------------------
-- Late confirmation (D8, FR-30c)
-- ---------------------------------------------------------------------------

-- Pairings that were alerted about this dose and would hear about it now.
create or replace function late_notice_pairings(p_dose uuid)
returns setof pairings
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select p.* from pairings p
   where p.id in (select a.pairing_id from alerts a where a.dose_event_id = p_dose)
     and p.status = 'active'
     and is_account_active(p.companion_id);
$$;

create or replace function dose_events_late_notice()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.status = 'confirmed' and new.confirmed_late and old.status in ('pending', 'missed') then
    insert into notices (recipient_id, kind, pairing_id, dose_event_id, payload)
    select p.companion_id, 'dose_confirmed_late', p.id, new.id,
           dose_notice_base(new, m) || jsonb_build_object('confirmed_at', iso_utc(new.confirmed_at))
      from late_notice_pairings(new.id) p
      join medications m on m.id = new.medication_id
    on conflict do nothing;
  end if;
  return null;
end;
$$;

create trigger dose_events_late_notice
  after update of status on dose_events
  for each row execute function dose_events_late_notice();

-- Whether the late-confirm dialog may say "Your companion will be told" (D12).
create or replace function companion_will_hear_late(p_dose uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (select 1 from dose_events d where d.id = p_dose and d.owner_id = auth.uid())
     and exists (select 1 from late_notice_pairings(p_dose));
$$;

-- ---------------------------------------------------------------------------
-- FR-06 notices when an account leaves or returns to the active state (D10)
-- ---------------------------------------------------------------------------

create or replace function account_status_pairing_notices()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_back boolean := new.state = 'active';
  v_name text;
begin
  if (old.state = 'active') = v_back then
    return null;
  end if;
  select display_name into v_name from profiles where id = new.account_id;

  insert into notices (recipient_id, kind, pairing_id, payload)
  select p.companion_id,
         case when v_back then 'primary_resumed' else 'primary_suspended' end::notice_kind, p.id,
         case when v_back then jsonb_build_object('primary_name', v_name)
              else jsonb_build_object('primary_name', v_name, 'reason', new.state::text) end
    from pairings p
   where p.primary_user_id = new.account_id and p.status = 'active';

  insert into notices (recipient_id, kind, pairing_id, payload)
  select p.primary_user_id,
         case when v_back then 'companion_resumed' else 'companion_suspended' end::notice_kind, p.id,
         jsonb_build_object('companion_name', v_name)
    from pairings p
   where p.companion_id = new.account_id and p.status = 'active';

  -- The companion's open view re-reads at once and loses (or regains) access.
  perform bump_pairing_signal(p.id) from pairings p
   where p.primary_user_id = new.account_id and p.status = 'active';
  return null;
end;
$$;

create trigger account_status_pairing_notices
  after update of state on account_status
  for each row execute function account_status_pairing_notices();

-- ---------------------------------------------------------------------------
-- Live updates for companions (D5): any dose or medicine change bumps the owner's signals
-- ---------------------------------------------------------------------------

create or replace function bump_signals_for_row()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform bump_pairing_signals(coalesce(new.owner_id, old.owner_id));
  return null;
end;
$$;

create trigger dose_events_bump_signals
  after insert or update or delete on dose_events
  for each row execute function bump_signals_for_row();

create trigger medications_bump_signals
  after insert or update on medications
  for each row execute function bump_signals_for_row();

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------

revoke all on function mark_notices_read(uuid[])        from public, anon;
revoke all on function leave_pairing(uuid)              from public, anon;
revoke all on function record_sync()                    from public, anon;
revoke all on function companion_will_hear_late(uuid)   from public, anon;
revoke all on function issue_companion_alert(uuid, int, boolean, timestamptz) from public, anon, authenticated;
revoke all on function dose_notice_base(dose_events, medications) from public, anon, authenticated;
revoke all on function late_notice_pairings(uuid)       from public, anon, authenticated;
revoke all on function dose_events_late_notice()        from public, anon, authenticated;
revoke all on function account_status_pairing_notices() from public, anon, authenticated;
revoke all on function bump_signals_for_row()           from public, anon, authenticated;

grant execute on function mark_notices_read(uuid[])      to authenticated;
grant execute on function leave_pairing(uuid)            to authenticated;
grant execute on function record_sync()                  to authenticated;
grant execute on function companion_will_hear_late(uuid) to authenticated;
grant execute on function issue_companion_alert(uuid, int, boolean, timestamptz) to service_role;
