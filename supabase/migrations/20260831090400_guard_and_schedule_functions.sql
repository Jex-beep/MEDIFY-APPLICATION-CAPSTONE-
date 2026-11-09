-- Medify — 0005 Duplicate-entry guard and schedule expansion
--
-- These two functions carry the system's central behaviours. They live in the
-- database rather than in application code so that the answer to "have I
-- already taken this?" and the set of doses that exist cannot differ between
-- the web client, the mobile client and the scheduled server process.

-- ---------------------------------------------------------------------------
-- Duplicate-entry guard (FR-19, FR-20, FR-21)
-- ---------------------------------------------------------------------------

-- The guard interval is the shorter of the configured cap (two hours) or half
-- the interval to the next scheduled dose, so that a legitimate second dose
-- within a short-interval regimen is never blocked (FR-20).
create or replace function guard_interval_for(p_dose_event_id uuid)
returns interval
language plpgsql
stable
as $$
declare
  v_dose      dose_events;
  v_as_needed boolean;
  v_cap       interval;
  v_next_gap  interval;
begin
  select * into v_dose from dose_events where id = p_dose_event_id;
  if not found then
    return null;
  end if;

  select m.is_as_needed into v_as_needed
  from medications m
  where m.id = v_dose.medication_id;

  -- An as-needed medication is exempt from the guard entirely (FR-21).
  if v_as_needed then
    return null;
  end if;

  select make_interval(mins => t.guard_cap_minutes) into v_cap
  from system_timing t
  where t.id;

  select min(d.scheduled_for) - v_dose.scheduled_for into v_next_gap
  from dose_events d
  where d.medication_id = v_dose.medication_id
    and d.scheduled_for > v_dose.scheduled_for;

  if v_next_gap is null then
    return v_cap;
  end if;

  return least(v_cap, v_next_gap / 2);
end;
$$;

-- The moment the guard lifts, measured from the confirmation itself. Null when
-- the dose is not confirmed, or when the medication is as-needed.
create or replace function guard_until(p_dose_event_id uuid)
returns timestamptz
language plpgsql
stable
as $$
declare
  v_confirmed_at timestamptz;
  v_interval     interval;
begin
  select confirmed_at into v_confirmed_at
  from dose_events
  where id = p_dose_event_id and status = 'confirmed';

  if v_confirmed_at is null then
    return null;
  end if;

  v_interval := guard_interval_for(p_dose_event_id);
  if v_interval is null then
    return null;
  end if;

  return v_confirmed_at + v_interval;
end;
$$;

-- ---------------------------------------------------------------------------
-- Schedule expansion (FR-09, FR-11, FR-15)
-- ---------------------------------------------------------------------------

-- Expands a medication record into concrete dose events across a date horizon.
-- Materialising the schedule rather than deriving it on read is what lets the
-- scheduled server process find the doses now due in one indexed query, and
-- what gives each dose a stable identity to confirm, skip and alert against.
--
-- Regeneration is non-destructive: only future *pending* rows are replaced, so
-- no confirmed or deliberately skipped dose is ever lost to a schedule edit.
create or replace function regenerate_dose_events(
  p_medication_id uuid,
  p_horizon_days  int default null
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_med      medications;
  v_tz       text;
  v_horizon  int;
  v_from     date;
  v_to       date;
  v_inserted int := 0;
begin
  select * into v_med from medications where id = p_medication_id;
  if not found then
    raise exception 'medication % not found', p_medication_id
      using errcode = 'MDO01';
  end if;

  -- This function is security definer, so it bypasses row-level security by
  -- design: the scheduled server process must regenerate doses for every
  -- account. That makes an explicit ownership check mandatory here. Without it
  -- any authenticated caller holding another account's medication id could
  -- delete that account's future pending doses (FR-25, NFR-17).
  --
  -- auth.uid() is null when the caller is the service role, which is the
  -- scheduler and is permitted. Any other caller must own the medication.
  if auth.uid() is not null and v_med.owner_id <> auth.uid() then
    raise exception 'medication % not found', p_medication_id
      using errcode = 'MDO01';
  end if;

  select p.timezone into v_tz from profiles p where p.id = v_med.owner_id;
  v_tz := coalesce(v_tz, 'Asia/Manila');

  select coalesce(p_horizon_days, t.schedule_horizon_days) into v_horizon
  from system_timing t where t.id;

  -- Never regenerate into the past: history is immutable.
  v_from := greatest(v_med.starts_on, (now() at time zone v_tz)::date);
  v_to   := least(
    coalesce(v_med.ends_on, v_from + v_horizon),
    v_from + v_horizon
  );

  -- Clear future pending rows only. Confirmed, skipped and missed rows stand.
  delete from dose_events d
  where d.medication_id = p_medication_id
    and d.status = 'pending'
    and d.scheduled_for > now();

  if not v_med.is_active or v_to < v_from then
    return 0;
  end if;

  -- An as-needed medication has no scheduled doses; it is confirmed on demand.
  if v_med.is_as_needed then
    return 0;
  end if;

  if v_med.regimen_type = 'interval' then
    -- Doses are generated at a fixed number of hours from the first dose time
    -- the user sets (FR-11). Interval regimens are clock-scheduled only.
    insert into dose_events (
      medication_id, owner_id, scheduled_for, window_ends_at, schedule_kind, window_name
    )
    select
      v_med.id,
      v_med.owner_id,
      slot,
      null,
      'clock'::schedule_kind,
      null
    from generate_series(
      ((v_med.starts_on + v_med.interval_anchor_time) at time zone v_tz),
      ((v_to + time '23:59:59') at time zone v_tz),
      make_interval(hours => v_med.interval_hours)
    ) as slot
    where slot >= ((v_from::timestamp) at time zone v_tz)
    on conflict (medication_id, scheduled_for) do nothing;

  else
    insert into dose_events (
      medication_id, owner_id, scheduled_for, window_ends_at, schedule_kind, window_name
    )
    select
      v_med.id,
      v_med.owner_id,
      case se.kind
        when 'clock'  then ((d.day + se.clock_time) at time zone v_tz)
        when 'window' then ((d.day + wb.starts_at)  at time zone v_tz)
      end,
      case se.kind
        when 'window' then ((d.day + wb.ends_at) at time zone v_tz)
        else null
      end,
      se.kind,
      se.window_name
    from generate_series(v_from, v_to, interval '1 day') as d (day)
    cross join schedule_entries se
    left join lateral window_bounds(se.window_name) wb on se.kind = 'window'
    where se.medication_id = v_med.id
      -- Daily runs every day; alternate-day runs on every second day counted
      -- from the medication's start date; a taper runs only within the date
      -- range of one of its steps (FR-09).
      and (
        v_med.regimen_type = 'daily'
        or (
          v_med.regimen_type = 'alternate_day'
          and ((d.day::date - v_med.starts_on) % 2) = 0
        )
        or (
          v_med.regimen_type = 'tapering'
          and exists (
            select 1 from regimen_steps rs
            where rs.medication_id = v_med.id
              and d.day::date between rs.starts_on and rs.ends_on
          )
        )
      )
    on conflict (medication_id, scheduled_for) do nothing;
  end if;

  get diagnostics v_inserted = row_count;
  return v_inserted;
end;
$$;

comment on function regenerate_dose_events is
  'Expands a medication into dose events over the configured horizon (FR-09, FR-11). Preserves all non-pending history.';
