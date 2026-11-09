-- Medify — 0011 Adherence periods in the user's timezone
--
-- v_adherence_summary bucketed doses with date_trunc over a timestamptz, which
-- Postgres resolves in the session's timezone. The API connects in UTC, so for
-- a user in Asia/Manila every week and month boundary sat eight hours late: at
-- 02:00 on Monday the 14th their report still showed the week beginning the
-- 7th, and a dose taken in those hours landed in the previous week.
--
-- This is the same defect recorded as D-06b for dose generation, in a second
-- place. Periods are now truncated against the owner's timezone, and
-- period_start is a plain date — the local calendar day the period begins —
-- so no consumer has to reason about instants to decide which period it is in.

drop view if exists v_adherence_summary;

create view v_adherence_summary
with (security_invoker = true)
as
with local_doses as (
  select
    d.owner_id,
    d.medication_id,
    m.name as medication_name,
    d.status,
    d.scheduled_for,
    -- The dose's moment, expressed as a wall clock in the owner's zone. Every
    -- boundary below is drawn against this rather than against UTC.
    (d.scheduled_for at time zone coalesce(p.timezone, 'Asia/Manila')) as local_scheduled_for
  from dose_events d
  join medications m on m.id = d.medication_id
  join profiles    p on p.id = d.owner_id
),
bucketed as (
  select
    owner_id, medication_id, medication_name, status, scheduled_for,
    'week'::text                                   as period_type,
    date_trunc('week', local_scheduled_for)::date  as period_start
  from local_doses

  union all

  select
    owner_id, medication_id, medication_name, status, scheduled_for,
    'month'::text,
    date_trunc('month', local_scheduled_for)::date
  from local_doses
)
select
  owner_id,
  medication_id,
  medication_name,
  period_type,
  period_start,

  count(*) filter (where status = 'confirmed')                        as confirmed_count,
  count(*) filter (where status = 'skipped')                          as skipped_count,

  -- Unconfirmed only once the moment has passed. A dose later today has not
  -- been missed; it has not happened.
  count(*) filter (where status in ('pending', 'missed')
                     and scheduled_for < now())                       as unconfirmed_count,

  -- The denominator: doses the user either took or should have taken by now.
  --
  -- Not "everything whose time has passed". A dose can be confirmed ahead of
  -- its scheduled moment — an as-needed dose, or one taken early — and
  -- counting the confirmation without counting the dose produced adherence
  -- figures above 100%.
  --
  -- Deliberate skips are excluded from both sides. The user chose not to take
  -- the dose, so it is neither an adherence success nor a failure; including
  -- it here would quietly penalise the very act FR-18 exists to record as
  -- legitimate. Skips are reported separately, and in full.
  count(*) filter (where status = 'confirmed'
                      or (status in ('pending', 'missed')
                          and scheduled_for < now()))                 as accountable_count,

  count(*)                                                            as scheduled_count
from bucketed
group by owner_id, medication_id, medication_name, period_type, period_start;

comment on view v_adherence_summary is
  'Weekly and monthly adherence counts, bucketed in the owner''s timezone (FR-39, D-06b). period_start is the local calendar date the period begins.';
