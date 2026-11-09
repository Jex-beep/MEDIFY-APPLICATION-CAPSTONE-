-- Medify — 0007 Views
--
-- Every view is declared security_invoker so that the row-level security of the
-- underlying tables applies to the querying user. Without it a view would run
-- with its owner's rights and become a hole straight through NFR-17.

-- ---------------------------------------------------------------------------
-- The day's dose list (FR-15, FR-19, NFR-03)
-- ---------------------------------------------------------------------------

-- One row per dose event, carrying everything the confirmation screen needs so
-- that no client computes timing of its own (NFR-29).
create view v_dose_list
with (security_invoker = true)
as
select
  d.id,
  d.medication_id,
  d.owner_id,
  d.scheduled_for,
  d.window_ends_at,
  d.schedule_kind,
  d.window_name,
  d.status,
  d.confirmed_at,
  d.skipped_at,
  d.source,

  m.name                    as medication_name,
  m.dosage,
  m.form,
  m.priority,
  m.meal_requirement,
  m.is_as_needed,
  m.disclose_name_in_alerts,

  -- The moment an unconfirmed dose is reported to the companion. For a
  -- windowed dose the grace period runs from the end of the window (FR-10).
  coalesce(d.window_ends_at, d.scheduled_for) + grace_period(m.priority)
                            as grace_deadline,

  -- Duplicate-entry guard state, derived from the most recent confirmed dose
  -- of the same medication (FR-19, FR-20, FR-21).
  last_confirmed.confirmed_at        as medication_last_confirmed_at,
  last_confirmed.guard_until         as medication_guard_until,
  coalesce(last_confirmed.guard_until > now(), false)
                                     as is_guarded

from dose_events d
join medications m on m.id = d.medication_id
left join lateral (
  select
    c.confirmed_at,
    guard_until(c.id) as guard_until
  from dose_events c
  where c.medication_id = d.medication_id
    and c.status = 'confirmed'
  order by c.confirmed_at desc
  limit 1
) last_confirmed on true;

comment on view v_dose_list is
  'Dose events enriched with grace deadline and duplicate-entry guard state. The client renders this; it never derives timing itself.';

-- ---------------------------------------------------------------------------
-- Adherence summary (FR-39)
-- ---------------------------------------------------------------------------

-- Counts of confirmed, deliberately skipped and unconfirmed doses, grouped by
-- medication and by period. A dose still in the future is not yet unconfirmed
-- and is excluded from the denominator.
create view v_adherence_summary
with (security_invoker = true)
as
with counted as (
  select
    d.owner_id,
    d.medication_id,
    m.name as medication_name,
    'week'::text as period_type,
    date_trunc('week', d.scheduled_for) as period_start,
    d.status,
    d.scheduled_for
  from dose_events d
  join medications m on m.id = d.medication_id

  union all

  select
    d.owner_id,
    d.medication_id,
    m.name,
    'month'::text,
    date_trunc('month', d.scheduled_for),
    d.status,
    d.scheduled_for
  from dose_events d
  join medications m on m.id = d.medication_id
)
select
  owner_id,
  medication_id,
  medication_name,
  period_type,
  period_start,
  count(*) filter (where status = 'confirmed')                       as confirmed_count,
  count(*) filter (where status = 'skipped')                         as skipped_count,
  count(*) filter (where status in ('pending', 'missed')
                     and scheduled_for < now())                      as unconfirmed_count,
  count(*) filter (where scheduled_for < now())                      as elapsed_count,
  count(*)                                                           as scheduled_count
from counted
group by owner_id, medication_id, medication_name, period_type, period_start;

comment on view v_adherence_summary is
  'Weekly and monthly adherence counts derived from the dose event log, so the summary cannot drift from the record it reports (FR-39).';

-- ---------------------------------------------------------------------------
-- Pairing contacts (FR-22, FR-23, FR-26)
-- ---------------------------------------------------------------------------

-- Both participants in a pairing may see the other's display name, which is
-- the whole of the profile data a pairing exposes. It is what lets a companion
-- see who invited them and which account an alert concerns. Nothing about the
-- paired account's medications or doses is reachable from here (FR-25).
--
-- This is the one view that deliberately does NOT run as the invoker. The
-- profiles table is readable only by its owner, so an invoker-rights view would
-- return a null display name for the counterparty. Running as definer with an
-- explicit auth.uid() filter is narrower than the alternative, which would be a
-- profiles policy exposing every column of a paired account to the other side.
-- The filter below is what confines the result to pairings the caller is in.
create view v_pairing_contacts
with (security_invoker = false)
as
select
  p.id,
  p.primary_user_id,
  p.companion_id,
  p.invited_email,
  p.status,
  p.invited_at,
  p.responded_at,
  p.paused_at,
  p.revoked_at,
  primary_profile.display_name   as primary_user_display_name,
  companion_profile.display_name as companion_display_name
from pairings p
left join profiles primary_profile   on primary_profile.id   = p.primary_user_id
left join profiles companion_profile on companion_profile.id = p.companion_id
where p.primary_user_id = auth.uid()
   or p.companion_id = auth.uid()
   or (p.status = 'invited'
       and lower(p.invited_email) = lower(coalesce(auth.jwt() ->> 'email', '')));

comment on view v_pairing_contacts is
  'Pairings the caller participates in, with counterparty display names only. Exposes no medication or dose data (FR-25).';

-- ---------------------------------------------------------------------------
-- Inventory with derived low-stock state (FR-35, FR-37)
-- ---------------------------------------------------------------------------

-- The threshold is expressed in days, and the corresponding dose count is
-- derived from the medication's regimen, because the value of a warning lies
-- in the time it leaves the user to act rather than in the number of tablets
-- remaining (FR-35).
create view v_inventory_status
with (security_invoker = true)
as
select
  i.medication_id,
  m.owner_id,
  m.name as medication_name,
  i.remaining_units,
  i.refill_threshold_days,
  i.last_refill_at,
  doses.doses_per_day,
  case
    when doses.doses_per_day > 0
      then round(i.remaining_units / doses.doses_per_day, 1)
    else null
  end as days_remaining,
  case
    when doses.doses_per_day > 0
      then i.remaining_units <= (doses.doses_per_day * i.refill_threshold_days)
    else false
  end as is_low_stock
from inventory i
join medications m on m.id = i.medication_id
left join lateral (
  select
    case
      when m.regimen_type = 'interval' and m.interval_hours > 0
        then 24.0 / m.interval_hours
      when m.regimen_type = 'alternate_day'
        then (select count(*) from schedule_entries se where se.medication_id = m.id) / 2.0
      else (select count(*) from schedule_entries se where se.medication_id = m.id)::numeric
    end as doses_per_day
) doses on true;
