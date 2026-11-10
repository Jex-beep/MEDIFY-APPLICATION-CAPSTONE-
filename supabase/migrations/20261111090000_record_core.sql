-- Medify — iteration 6, migration 1: Record core (plan D1, D2 helpers, D3)
--
-- Fixes C35-C37: v_adherence_summary counted every pending dose whose time had passed as
-- unconfirmed (including doses still due, inside grace, or withdrawn and still confirmable),
-- counted late doses as on time, and included as-needed rows. One outcome function now
-- mirrors v_day_doses.card_state, so Record can never disagree with Today.
--
-- Every day boundary is drawn with `date::timestamp at time zone tz`, which does not depend
-- on the session's timezone (C41, the it-3 D-06b class of bug).

-- ---------------------------------------------------------------------------
-- D1. What a dose counts as. The same branches as card_state, in the same order.
-- ---------------------------------------------------------------------------
create or replace function dose_outcome(d dose_events, p_now timestamptz)
returns text
language sql
stable
set search_path = public, pg_temp
as $$
  select case
    when d.status = 'skipped' then 'skipped'
    when d.status = 'confirmed' and d.confirmed_late then 'late'
    when d.status = 'confirmed' then 'on_time'
    when d.status = 'missed' then 'not_confirmed'
    when d.withdrawn_at is not null then
      case when p_now >= dose_late_deadline(d) then 'not_confirmed' else 'open' end
    when p_now >= grace_deadline(d) then 'not_confirmed'
    else 'open'
  end;
$$;

comment on function dose_outcome(dose_events, timestamptz) is
  'FR-39/FR-30b: on_time | late | skipped | not_confirmed | open. Mirrors v_day_doses.card_state; open is never counted.';

-- Part of the day: a window dose uses its window; a clock dose its owner-local time
-- (before 11:00 morning, before 17:00 afternoon, otherwise evening), as periodOf() does.
create or replace function record_period(p_kind schedule_kind, p_window time_window, p_local timestamp)
returns text
language sql
immutable
set search_path = public, pg_temp
as $$
  select case
    when p_kind = 'window' and p_window is not null then p_window::text
    when p_local::time < time '11:00' then 'morning'
    when p_local::time < time '17:00' then 'afternoon'
    else 'evening'
  end;
$$;

-- ---------------------------------------------------------------------------
-- D2. Internal helpers (granted to nobody; called only from the Record RPCs)
-- ---------------------------------------------------------------------------

-- Whose record: the caller's own (no pairing), or the primary user of an active pairing in
-- which the caller is the companion. companion_access_ok raises MDP01 and is re-checked on
-- every call, so a pause, an end or an inactive account applies to the very next read.
create or replace function record_owner(p_pairing_id uuid)
returns uuid
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
begin
  if p_pairing_id is null then
    if v_uid is null then
      raise exception 'not signed in' using errcode = '42501';
    end if;
    return v_uid;
  end if;
  return companion_access_ok(p_pairing_id);
end;
$$;

-- At most 366 days, inclusive, with the start on or before the end.
create or replace function record_check_range(p_from date, p_to date)
returns void
language plpgsql
immutable
security definer
set search_path = public, pg_temp
as $$
begin
  if p_from is null or p_to is null or p_from > p_to or p_to - p_from > 365 then
    raise exception 'range must be 1 to 366 days' using errcode = 'MDV01';
  end if;
end;
$$;

-- Every decided scheduled dose of one owner whose owner-local day is in [p_from, p_to].
-- Times come back as owner-local strings, so no client ever formats an instant here (C41).
create or replace function record_doses(
  p_owner uuid,
  p_from  date,
  p_to    date,
  p_now   timestamptz default now()
)
returns table (
  id                    uuid,
  medication_id         uuid,
  medication_name       text,
  dosage                text,
  form                  text,
  scheduled_for         timestamptz,
  local_day             date,
  local_time            text,
  period                text,
  schedule_kind         schedule_kind,
  window_name           time_window,
  outcome               text,
  confirmed_local_day   date,
  confirmed_local_time  text,
  skipped_local_time    text,
  withdrawn_local_time  text
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_now   timestamptz := least(coalesce(p_now, now()), now());
  v_tz    text;
  v_start timestamptz;
  v_end   timestamptz;
begin
  select coalesce(p.timezone, 'Asia/Manila') into v_tz from profiles p where p.id = p_owner;
  v_tz := coalesce(v_tz, 'Asia/Manila');
  v_start := p_from::timestamp at time zone v_tz;
  v_end := (p_to + 1)::timestamp at time zone v_tz;

  return query
  select x.id, x.medication_id, x.medication_name, x.dosage, x.form, x.scheduled_for,
         x.loc::date,
         to_char(x.loc, 'HH24:MI'),
         record_period(x.schedule_kind, x.window_name, x.loc),
         x.schedule_kind, x.window_name, x.outcome,
         (x.confirmed_at at time zone v_tz)::date,
         to_char(x.confirmed_at at time zone v_tz, 'HH24:MI'),
         to_char(x.skipped_at at time zone v_tz, 'HH24:MI'),
         to_char(x.withdrawn_at at time zone v_tz, 'HH24:MI')
    from (
      select d.id, d.medication_id, m.name as medication_name,
             coalesce(d.dosage, m.dosage) as dosage, m.form, d.scheduled_for,
             d.scheduled_for at time zone v_tz as loc,
             d.schedule_kind, d.window_name, d.confirmed_at, d.skipped_at, d.withdrawn_at,
             dose_outcome(d, v_now) as outcome
        from dose_events d
        join medications m on m.id = d.medication_id
       -- SECURITY DEFINER bypasses RLS: this owner filter is the only guard.
       where d.owner_id = p_owner
         and not m.is_as_needed
         and d.scheduled_for >= v_start
         and d.scheduled_for < v_end
    ) x
   where x.outcome <> 'open';
end;
$$;

-- ---------------------------------------------------------------------------
-- D3. v_adherence_summary, recounted with dose_outcome (kept for reporting and Studio;
-- the app reads the RPCs, and companions never read this view).
-- ---------------------------------------------------------------------------
drop view if exists v_adherence_summary;

create view v_adherence_summary
with (security_invoker = true)
as
with decided as (
  select
    d.owner_id,
    d.medication_id,
    m.name as medication_name,
    dose_outcome(d, now()) as outcome,
    (d.scheduled_for at time zone coalesce(p.timezone, 'Asia/Manila')) as local_scheduled_for
  from dose_events d
  join medications m on m.id = d.medication_id
  join profiles    p on p.id = d.owner_id
  where not m.is_as_needed
),
bucketed as (
  select owner_id, medication_id, medication_name, outcome,
         'week'::text as period_type,
         date_trunc('week', local_scheduled_for)::date as period_start
    from decided where outcome <> 'open'
  union all
  select owner_id, medication_id, medication_name, outcome,
         'month'::text,
         date_trunc('month', local_scheduled_for)::date
    from decided where outcome <> 'open'
)
select
  owner_id,
  medication_id,
  medication_name,
  period_type,
  period_start,
  count(*) filter (where outcome in ('on_time', 'late'))                     as confirmed_count,
  count(*) filter (where outcome = 'skipped')                                as skipped_count,
  count(*) filter (where outcome = 'not_confirmed')                          as unconfirmed_count,
  count(*) filter (where outcome in ('on_time', 'late', 'not_confirmed'))    as accountable_count,
  count(*)                                                                   as scheduled_count,
  count(*) filter (where outcome = 'on_time')                                as on_time_count,
  count(*) filter (where outcome = 'late')                                   as late_count
from bucketed
group by owner_id, medication_id, medication_name, period_type, period_start;

comment on view v_adherence_summary is
  'FR-39: weekly and monthly counts of decided doses in the owner''s timezone (D3). The app uses the record_* RPCs; companions never read this view.';

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------
revoke all on v_adherence_summary from anon;

revoke all on function dose_outcome(dose_events, timestamptz)                   from public, anon;
revoke all on function record_period(schedule_kind, time_window, timestamp)     from public, anon;
grant execute on function dose_outcome(dose_events, timestamptz)                to authenticated, service_role;
grant execute on function record_period(schedule_kind, time_window, timestamp)  to authenticated, service_role;

revoke all on function record_owner(uuid)                                       from public, anon, authenticated;
revoke all on function record_check_range(date, date)                          from public, anon, authenticated;
revoke all on function record_doses(uuid, date, date, timestamptz)              from public, anon, authenticated;
