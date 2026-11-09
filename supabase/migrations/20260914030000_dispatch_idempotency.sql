-- Medify — 0010 Dispatch idempotency
--
-- The scheduled server process fires every minute and re-examines every dose
-- that is due. Without a uniqueness constraint it would prompt the user again
-- on each pass for the rest of the day, which is the alert fatigue this design
-- exists to avoid (FR-27, FR-29).
--
-- The alerts table already carries `unique (dose_event_id, stage)`, which does
-- the same job for companion alerts and enforces the two-stage limit of FR-33.
-- This adds the equivalent for prompts.

create unique index notification_dispatches_dose_kind_uq
  on notification_dispatches (dose_event_id, kind)
  where dose_event_id is not null;

comment on index notification_dispatches_dose_kind_uq is
  'One dispatch of each kind per dose. Makes the minute-cron safe to re-run (FR-29).';

-- ---------------------------------------------------------------------------
-- The scheduler's working set
-- ---------------------------------------------------------------------------

-- Everything the scheduled process needs about an unresolved dose, in one
-- indexed read. The joins belong here rather than in JavaScript: the server
-- runs this query every minute across every account, and assembling it client-
-- side would mean several round trips per dose.
--
-- Confirmed and deliberately skipped doses are excluded by the WHERE clause, so
-- a dose the user has dealt with never reaches the dispatchers at all (FR-29).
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

  m.name                            as medication_name,
  m.priority,
  m.disclose_name_in_alerts,

  -- For a windowed dose the grace period runs from the close of the window,
  -- not its opening (FR-10).
  coalesce(d.window_ends_at, d.scheduled_for)                        as grace_starts_at,
  coalesce(d.window_ends_at, d.scheduled_for) + grace_period(m.priority)
                                                                     as grace_deadline,

  p.display_name                    as owner_display_name,
  p.timezone                        as owner_timezone,

  -- Drives the unverified marking: a confirmation recorded offline may not have
  -- reached the server yet (NFR-15).
  (select max(dv.last_synced_at) from devices dv where dv.account_id = d.owner_id)
                                                                     as owner_last_synced_at,

  exists (
    select 1 from notification_dispatches nd
    where nd.dose_event_id = d.id and nd.kind = 'due_dose'
  )                                                                  as prompt_sent,

  (select count(*) from alerts a where a.dose_event_id = d.id)::int  as alert_stages_sent

from dose_events d
join medications m on m.id = d.medication_id
join profiles   p on p.id = d.owner_id
where d.status in ('pending', 'missed');

comment on view v_scheduler_doses is
  'Unresolved doses with grace deadline and dispatch history, for the scheduled server process (FR-30).';

