-- Medify — iteration 3, migration 4: regimen versions and dose generation
-- (plan D5 tables and helpers, D6)
--
-- Fixes C4 (generation started at 00:00, so a medicine added at 07:20 got an
-- already-overdue 07:00 dose and a false companion alert) with an activation
-- cutoff, and C7 (doses existed only 14 days past the last save, so a user who
-- never edited silently stopped getting alerts) with an insert-only top-up.

alter table medications
  add column stopped_at             timestamptz,
  add column regimen_effective_from timestamptz not null default now();

update medications set stopped_at = updated_at where not is_active;
update medications set regimen_effective_from = created_at;

alter table medications
  add constraint medications_stopped_ck check (is_active = (stopped_at is null)),
  add constraint medications_interval_hours_ck
    check (interval_hours is null or interval_hours in (4, 6, 8));

-- ---------------------------------------------------------------------------
-- Regimen history (domain RegimenVersion)
-- ---------------------------------------------------------------------------

-- The medications row holds the LATEST regimen; this table is the history the
-- client shows as versions[]. Written only by the medicine RPCs. Only a pending
-- row (effective_from in the future) is ever deleted, and only by an edit or a
-- restart that replaces it.
create table medication_regimen_versions (
  id             uuid           primary key default gen_random_uuid(),
  medication_id  uuid           not null references medications (id) on delete cascade,
  owner_id       uuid           not null references profiles (id) on delete cascade,
  effective_from timestamptz    not null,
  priority       priority_level not null,
  -- The domain Regimen JSON (camelCase), with schedule entry / step ids.
  regimen        jsonb          not null,
  created_at     timestamptz    not null default now()
);

create index medication_regimen_versions_med_idx
  on medication_regimen_versions (medication_id, effective_from);

alter table medication_regimen_versions enable row level security;
revoke all on medication_regimen_versions from anon;

create policy medication_regimen_versions_select_own on medication_regimen_versions
  for select to authenticated
  using (owner_id = auth.uid());

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

create or replace function owner_timezone(p_owner uuid)
returns text
language sql
stable
as $$
  select coalesce((select p.timezone from profiles p where p.id = p_owner), 'Asia/Manila');
$$;

-- Midnight at the start of the local day that contains p_at.
create or replace function local_day_start(p_at timestamptz, p_tz text)
returns timestamptz
language sql
stable
as $$
  select date_trunc('day', p_at at time zone p_tz) at time zone p_tz;
$$;

create or replace function medication_slots_json(p_medication_id uuid)
returns jsonb
language sql
stable
as $$
  select coalesce(jsonb_agg(
           case se.kind
             when 'clock' then jsonb_build_object('id', se.id, 'timing',
               jsonb_build_object('kind', 'fixed', 'time', to_char(se.clock_time, 'HH24:MI')))
             else jsonb_build_object('id', se.id, 'timing',
               jsonb_build_object('kind', 'window', 'window', se.window_name))
           end
           order by se.kind, se.clock_time, se.window_name), '[]'::jsonb)
  from schedule_entries se
  where se.medication_id = p_medication_id;
$$;

-- The domain Regimen JSON built from the current rows.
create or replace function medication_regimen_json(p_medication_id uuid)
returns jsonb
language sql
stable
as $$
  select case
    when m.is_as_needed then jsonb_build_object('type', 'asNeeded')
    when m.regimen_type = 'daily' then
      jsonb_build_object('type', 'daily', 'slots', medication_slots_json(m.id))
    when m.regimen_type = 'alternate_day' then
      jsonb_build_object('type', 'alternateDay',
        'startDate', to_char(m.starts_on, 'YYYY-MM-DD'),
        'slots', medication_slots_json(m.id))
    when m.regimen_type = 'tapering' then
      jsonb_build_object('type', 'tapering',
        'steps', (select coalesce(jsonb_agg(jsonb_build_object(
                     'id', rs.id, 'dosage', rs.dosage,
                     'startDate', to_char(rs.starts_on, 'YYYY-MM-DD'),
                     'endDate', to_char(rs.ends_on, 'YYYY-MM-DD'))
                   order by rs.starts_on, rs.step_index), '[]'::jsonb)
                  from regimen_steps rs where rs.medication_id = m.id),
        'slots', medication_slots_json(m.id))
    else
      jsonb_build_object('type', 'interval',
        'intervalHours', m.interval_hours,
        'firstDoseTime', to_char(m.interval_anchor_time, 'HH24:MI'))
  end
  from medications m
  where m.id = p_medication_id;
$$;

-- Slots without ids or per-time meal overrides, in a fixed order.
create or replace function canonical_slots(p_slots jsonb)
returns jsonb
language sql
immutable
as $$
  select coalesce(jsonb_agg(t.timing order by t.kind, t.sort_key), '[]'::jsonb)
  from (
    select s -> 'timing' ->> 'kind' as kind,
           coalesce(s -> 'timing' ->> 'time', s -> 'timing' ->> 'window') as sort_key,
           case when s -> 'timing' ->> 'kind' = 'fixed'
             then jsonb_build_object('kind', 'fixed', 'time', s -> 'timing' ->> 'time')
             else jsonb_build_object('kind', 'window', 'window', s -> 'timing' ->> 'window')
           end as timing
    from jsonb_array_elements(coalesce(p_slots, '[]'::jsonb)) s
  ) t;
$$;

-- For change detection: mirrors the client's isRegimenChanged (ids and
-- per-time meal overrides are ignored).
create or replace function canonical_regimen(p_regimen jsonb)
returns jsonb
language sql
immutable
as $$
  select case p_regimen ->> 'type'
    when 'daily' then
      jsonb_build_object('type', 'daily', 'slots', canonical_slots(p_regimen -> 'slots'))
    when 'alternateDay' then
      jsonb_build_object('type', 'alternateDay', 'startDate', p_regimen ->> 'startDate',
                         'slots', canonical_slots(p_regimen -> 'slots'))
    when 'tapering' then
      jsonb_build_object('type', 'tapering',
        'steps', (select coalesce(jsonb_agg(jsonb_build_object(
                     'dosage', btrim(s ->> 'dosage'),
                     'startDate', s ->> 'startDate', 'endDate', s ->> 'endDate')
                   order by s ->> 'startDate'), '[]'::jsonb)
                  from jsonb_array_elements(coalesce(p_regimen -> 'steps', '[]'::jsonb)) s),
        'slots', canonical_slots(p_regimen -> 'slots'))
    when 'interval' then
      jsonb_build_object('type', 'interval',
        'intervalHours', p_regimen -> 'intervalHours',
        'firstDoseTime', p_regimen ->> 'firstDoseTime')
    else jsonb_build_object('type', p_regimen ->> 'type')
  end;
$$;

-- True once any of today's doses of this medicine has opened or been recorded
-- (the client's hasTodayStarted). Today is the owner's local day of p_now.
create or replace function today_has_started(p_medication_id uuid, p_now timestamptz)
returns boolean
language sql
stable
as $$
  select exists (
    select 1
    from dose_events d
    cross join lateral (select local_day_start(p_now, owner_timezone(d.owner_id)) as day_start) b
    where d.medication_id = p_medication_id
      and d.scheduled_for >= b.day_start
      and d.scheduled_for < b.day_start + interval '1 day'
      and (d.status <> 'pending' or d.withdrawn_at is not null or dose_opens_at(d) <= p_now)
  );
$$;

-- ---------------------------------------------------------------------------
-- Generation with an activation cutoff (D6)
-- ---------------------------------------------------------------------------

-- Daily, alternate-day and reducing-dose regimens: one dose per schedule entry
-- per qualifying day. Doses already over before the cutoff are never created.
create or replace function generate_slot_doses(
  m medications, p_tz text, p_from date, p_to date, p_cutoff timestamptz
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count int;
begin
  insert into dose_events (
    medication_id, owner_id, scheduled_for, window_ends_at, schedule_kind, window_name,
    priority, dosage
  )
  select m.id, m.owner_id, x.scheduled_for, x.window_ends_at, x.kind, x.window_name,
         m.priority, x.dosage
  from (
    select se.kind, se.window_name, step.dosage,
           case se.kind
             when 'clock' then (d.day + se.clock_time) at time zone p_tz
             else (d.day + wb.starts_at) at time zone p_tz
           end as scheduled_for,
           case se.kind when 'window' then (d.day + wb.ends_at) at time zone p_tz end
             as window_ends_at
    from generate_series(p_from, p_to, interval '1 day') as d (day)
    cross join schedule_entries se
    left join lateral window_bounds(se.window_name) wb on se.kind = 'window'
    left join lateral (
      select rs.dosage from regimen_steps rs
      where rs.medication_id = m.id and d.day::date between rs.starts_on and rs.ends_on
      order by rs.step_index limit 1
    ) step on m.regimen_type = 'tapering'
    where se.medication_id = m.id
      and (m.regimen_type = 'daily'
        or (m.regimen_type = 'alternate_day' and ((d.day::date - m.starts_on) % 2) = 0)
        or (m.regimen_type = 'tapering' and step.dosage is not null))
  ) x
  where coalesce(x.window_ends_at, x.scheduled_for) >= p_cutoff
  on conflict (medication_id, scheduled_for) do nothing;

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- Interval regimens: every N hours from the first dose time on starts_on (FR-11).
create or replace function generate_interval_doses(
  m medications, p_tz text, p_from date, p_to date, p_cutoff timestamptz
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count int;
begin
  insert into dose_events (
    medication_id, owner_id, scheduled_for, window_ends_at, schedule_kind, window_name, priority
  )
  select m.id, m.owner_id, slot, null, 'clock', null, m.priority
  from generate_series(
    (m.starts_on + m.interval_anchor_time) at time zone p_tz,
    (p_to + time '23:59:59') at time zone p_tz,
    make_interval(hours => m.interval_hours)
  ) as slot
  where slot >= (p_from::timestamp at time zone p_tz)
    and slot >= p_cutoff
  on conflict (medication_id, scheduled_for) do nothing;

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- Materialises a medicine's doses from max(p_now, regimen_effective_from) to
-- the horizon. With p_replace, pending (never-withdrawn) doses from the cutoff
-- on are replaced first; recorded doses are never touched.
create or replace function generate_dose_events(
  p_medication_id uuid,
  p_replace       boolean,
  p_now           timestamptz default now()
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  m         medications;
  v_tz      text;
  v_cutoff  timestamptz;
  v_horizon int;
  v_from    date;
  v_to      date;
begin
  select * into m from medications where id = p_medication_id for update;
  if not found then
    raise exception 'medication not found' using errcode = 'MDO01';
  end if;

  v_tz := owner_timezone(m.owner_id);
  v_cutoff := greatest(p_now, m.regimen_effective_from);

  if p_replace then
    delete from dose_events d
     where d.medication_id = m.id
       and d.status = 'pending'
       and d.withdrawn_at is null
       and d.scheduled_for >= v_cutoff;
  end if;

  if m.stopped_at is not null or m.is_as_needed then
    return 0;
  end if;

  select t.schedule_horizon_days into v_horizon from system_timing t where t.id;
  v_from := greatest(m.starts_on, (v_cutoff at time zone v_tz)::date);
  v_to := (p_now at time zone v_tz)::date + v_horizon;
  if m.ends_on is not null then
    v_to := least(v_to, m.ends_on);
  end if;
  if v_to < v_from then
    return 0;
  end if;

  if m.regimen_type = 'interval' then
    return generate_interval_doses(m, v_tz, v_from, v_to, v_cutoff);
  end if;
  return generate_slot_doses(m, v_tz, v_from, v_to, v_cutoff);
end;
$$;

-- Kept for the old signature; service role only. The horizon argument is
-- ignored: generation always runs to system_timing.schedule_horizon_days.
create or replace function regenerate_dose_events(
  p_medication_id uuid,
  p_horizon_days  int default null
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
begin
  return generate_dose_events(p_medication_id, true);
end;
$$;

-- Insert-only top-up for the caller's own medicines: dose ids never change.
create or replace function top_up_my_dose_events()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id    uuid;
  v_total int := 0;
begin
  if auth.uid() is null then
    raise exception 'authentication required' using errcode = 'MDO01';
  end if;
  for v_id in
    select id from medications
     where owner_id = auth.uid() and is_active and not is_as_needed
  loop
    v_total := v_total + generate_dose_events(v_id, false);
  end loop;
  return v_total;
end;
$$;

-- The same for every active account; the scheduler calls it hourly (C7).
create or replace function top_up_all_dose_events()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id    uuid;
  v_total int := 0;
begin
  for v_id in
    select m.id from medications m
      join account_status s on s.account_id = m.owner_id and s.state = 'active'
     where m.is_active and not m.is_as_needed
  loop
    v_total := v_total + generate_dose_events(v_id, false);
  end loop;
  return v_total;
end;
$$;

revoke all on function owner_timezone(uuid)                   from public, anon;
revoke all on function local_day_start(timestamptz, text)     from public, anon;
revoke all on function medication_slots_json(uuid)            from public, anon;
revoke all on function medication_regimen_json(uuid)          from public, anon;
revoke all on function canonical_slots(jsonb)                 from public, anon;
revoke all on function canonical_regimen(jsonb)               from public, anon;
revoke all on function today_has_started(uuid, timestamptz)   from public, anon;
revoke all on function generate_slot_doses(medications, text, date, date, timestamptz)
  from public, anon, authenticated;
revoke all on function generate_interval_doses(medications, text, date, date, timestamptz)
  from public, anon, authenticated;
revoke all on function generate_dose_events(uuid, boolean, timestamptz)
  from public, anon, authenticated;
revoke all on function top_up_all_dose_events()               from public, anon, authenticated;
revoke all on function top_up_my_dose_events()                from public, anon;

grant execute on function top_up_my_dose_events()  to authenticated;
grant execute on function top_up_all_dose_events() to service_role;
grant execute on function generate_dose_events(uuid, boolean, timestamptz) to service_role;
