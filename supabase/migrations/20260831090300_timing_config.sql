-- Medify — 0004 Timing configuration
--
-- NFR-31 requires that the grace-period lengths, the escalation interval and
-- the guard-interval rule exist in exactly one place, so that they can be
-- changed once following a review with health workers rather than in several.
--
-- They are held here as a single row rather than as literals scattered through
-- application code. The scheduled server component loads this row at boot and
-- caches it (server/src/config/timing.js); the database functions below read it
-- directly; no client holds a copy. Changing a value is one UPDATE and one
-- server restart, with no client release.

create table system_timing (
  id                     boolean     primary key default true check (id),

  -- Grace periods by priority. A higher priority produces a shorter window and
  -- a faster alert (FR-31). Confirmed with health workers.
  grace_high_minutes     smallint    not null default 15  check (grace_high_minutes   between 1 and 720),
  grace_medium_minutes   smallint    not null default 30  check (grace_medium_minutes between 1 and 720),
  grace_low_minutes      smallint    not null default 60  check (grace_low_minutes    between 1 and 720),

  -- A second alert to the same companion, once, if the dose remains
  -- unconfirmed (FR-33). Alerting stops there.
  escalation_minutes     smallint    not null default 60  check (escalation_minutes between 1 and 720),

  -- The duplicate-entry guard is the shorter of this cap or half the interval
  -- to the next scheduled dose (FR-20).
  guard_cap_minutes      smallint    not null default 120 check (guard_cap_minutes between 1 and 720),

  -- Clock boundaries of the three time windows (FR-10). These are the one
  -- value in the requirements marked provisional, pending the second phase of
  -- requirements gathering with independent adults.
  morning_starts_at      time        not null default '06:00',
  morning_ends_at        time        not null default '11:00',
  afternoon_starts_at    time        not null default '11:00',
  afternoon_ends_at      time        not null default '17:00',
  evening_starts_at      time        not null default '17:00',
  evening_ends_at        time        not null default '22:00',

  -- How far ahead dose events are materialised.
  schedule_horizon_days  smallint    not null default 14 check (schedule_horizon_days between 1 and 90),

  updated_at             timestamptz not null default now()
);

insert into system_timing (id) values (true);

comment on table system_timing is
  'Single source of every time-dependent constant in the system (NFR-31). One row, enforced by the primary key check.';

-- Resolve a window name to its clock boundaries.
create or replace function window_bounds(p_window time_window)
returns table (starts_at time, ends_at time)
language sql
stable
as $$
  select
    case p_window
      when 'morning'   then t.morning_starts_at
      when 'afternoon' then t.afternoon_starts_at
      when 'evening'   then t.evening_starts_at
    end,
    case p_window
      when 'morning'   then t.morning_ends_at
      when 'afternoon' then t.afternoon_ends_at
      when 'evening'   then t.evening_ends_at
    end
  from system_timing t
  where t.id;
$$;

-- The grace period for a priority level, as an interval (FR-31).
create or replace function grace_period(p_priority priority_level)
returns interval
language sql
stable
as $$
  select make_interval(mins => case p_priority
    when 'high'   then t.grace_high_minutes
    when 'medium' then t.grace_medium_minutes
    when 'low'    then t.grace_low_minutes
  end)
  from system_timing t
  where t.id;
$$;

-- The moment after which an unconfirmed dose is reported to the companion.
-- For a dose scheduled within a time window the grace period runs from the end
-- of that window rather than from its opening (FR-10, scope).
create or replace function grace_deadline(p_dose dose_events)
returns timestamptz
language sql
stable
as $$
  select coalesce(p_dose.window_ends_at, p_dose.scheduled_for)
       + grace_period(m.priority)
  from medications m
  where m.id = p_dose.medication_id;
$$;
