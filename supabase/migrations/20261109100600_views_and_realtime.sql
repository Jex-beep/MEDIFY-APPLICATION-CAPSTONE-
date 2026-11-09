-- Medify — iteration 3, migration 7: views and realtime (plan D9)
--
-- v_day_doses gives the client every dose with its server-decided card state
-- (it-1 D1: the server decides each card's state; the client only renders it).
-- v_scheduler_doses keeps its column names, so the server JS is unchanged, but
-- now uses the priority snapshot (C5), skips withdrawn doses (FR-21a) and
-- skips accounts that are not active (C10, FR-05).

drop view if exists v_dose_list;

create view v_day_doses
with (security_invoker = true)
as
select
  s.*,
  case when s.card_state = 'notConfirmed' then s.blocking_guard_until end as late_opens_at
from (
  select
    d.id,
    d.owner_id,
    d.medication_id,
    d.scheduled_for,
    d.window_ends_at,
    d.schedule_kind,
    d.window_name,
    d.status,
    d.confirmed_at,
    d.skipped_at,
    d.confirmed_late,
    d.withdrawn_at,

    m.name                            as medication_name,
    coalesce(d.dosage, m.dosage)      as dosage,
    m.form,
    m.meal_requirement,
    d.priority,
    m.regimen_type,
    m.is_as_needed,
    m.interval_hours,
    m.stopped_at,

    dose_opens_at(d)                  as opens_at,
    grace_deadline(d)                 as grace_deadline,
    dose_late_deadline(d)             as late_deadline,
    guard_until(d.id)                 as own_guard_until,

    g.confirmed_at                    as blocked_by_logged_at,
    g.guard_until                     as blocking_guard_until,

    (select min(a.dispatched_at) from alerts a where a.dose_event_id = d.id)
                                      as companion_notified_at,

    case
      when d.status = 'skipped' then 'skipped'
      when d.status = 'confirmed' and d.confirmed_late then 'confirmedLate'
      when d.status = 'confirmed' then
        case when guard_until(d.id) > now() then 'loggedRecently' else 'confirmed' end
      when d.status = 'missed' then 'notConfirmed'
      when d.withdrawn_at is not null then
        case when now() >= dose_late_deadline(d) then 'notConfirmed'
             when g.guard_until is not null then 'guardBlocked'
             else 'due' end
      when now() >= grace_deadline(d) then 'notConfirmed'
      when now() < dose_opens_at(d) then 'notYetOpen'
      when g.guard_until is not null then 'guardBlocked'
      else 'due'
    end                               as card_state
  from dose_events d
  join medications m on m.id = d.medication_id
  -- The same medicine's latest confirmation on another dose, while its guard runs.
  left join lateral (
    select x.confirmed_at, x.guard_until
    from (
      select c.confirmed_at, guard_until(c.id) as guard_until
      from dose_events c
      where c.medication_id = d.medication_id
        and c.status = 'confirmed'
        and c.id <> d.id
      order by c.confirmed_at desc
      limit 1
    ) x
    where x.guard_until > now()
  ) g on true
) s;

comment on view v_day_doses is
  'Each dose with its server-decided card state and timing (it-1 D1/D2). The client renders this and decides no state itself.';

-- ---------------------------------------------------------------------------
-- The scheduler's working set (same columns as 20260914030000)
-- ---------------------------------------------------------------------------

drop view if exists v_scheduler_doses;

create view v_scheduler_doses
with (security_invoker = true)
as
select
  d.id,
  d.owner_id,
  d.medication_id,
  d.scheduled_for,
  d.window_ends_at,
  d.schedule_kind,
  d.status,

  m.name                                       as medication_name,
  d.priority,
  m.disclose_name_in_alerts,

  coalesce(d.window_ends_at, d.scheduled_for)  as grace_starts_at,
  grace_deadline(d)                            as grace_deadline,

  p.display_name                               as owner_display_name,
  p.timezone                                   as owner_timezone,

  (select max(dv.last_synced_at) from devices dv where dv.account_id = d.owner_id)
                                               as owner_last_synced_at,

  exists (
    select 1 from notification_dispatches nd
    where nd.dose_event_id = d.id and nd.kind = 'due_dose'
  )                                            as prompt_sent,

  (select count(*) from alerts a where a.dose_event_id = d.id)::int
                                               as alert_stages_sent

from dose_events d
join medications    m on m.id = d.medication_id
join profiles       p on p.id = d.owner_id
join account_status s on s.account_id = d.owner_id and s.state = 'active'
where d.status in ('pending', 'missed')
  and d.withdrawn_at is null;

comment on view v_scheduler_doses is
  'Unresolved doses of active accounts, with grace deadline from the priority snapshot and dispatch history (FR-05, FR-30).';

-- ---------------------------------------------------------------------------
-- Realtime: Today updates live across devices. RLS select policies scope
-- postgres_changes to the owner.
-- ---------------------------------------------------------------------------

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table dose_events, medications;
  end if;
end
$$;

revoke all on v_day_doses, v_scheduler_doses from anon;
