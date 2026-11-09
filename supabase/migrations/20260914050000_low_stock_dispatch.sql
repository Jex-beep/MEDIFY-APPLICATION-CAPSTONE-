-- Medify — 0012 Low-stock notification support
--
-- FR-37 requires the user to be told when a medication's remaining supply
-- falls below its refill threshold. Two things were missing: the scheduler
-- could not see whether a warning had already been sent, and there was nothing
-- to stop one arriving in the middle of the night.

-- ---------------------------------------------------------------------------
-- Quiet hours for supply warnings
-- ---------------------------------------------------------------------------

-- A refill warning is not urgent — the threshold exists precisely to give the
-- user days of notice — so there is no reason for one to wake anybody. Health
-- workers advised during requirements gathering that a user notified too often
-- would uninstall the application, and a 03:00 notification about a pharmacy
-- visit is exactly the kind that earns that.
--
-- Dose prompts and companion alerts are deliberately NOT subject to this. Those
-- are time-critical by definition and fire whenever the dose is due.
alter table system_timing
  add column low_stock_from_hour smallint not null default 8
    check (low_stock_from_hour between 0 and 23),
  add column low_stock_to_hour   smallint not null default 20
    check (low_stock_to_hour between 0 and 23);

comment on column system_timing.low_stock_from_hour is
  'Earliest local hour a refill warning may be sent. Dose prompts ignore this.';

-- ---------------------------------------------------------------------------
-- The scheduler's view of supply
-- ---------------------------------------------------------------------------

-- Recreated to carry low_stock_notified_at and the owner's timezone, so the
-- scheduled process can tell an unsent warning from one already delivered and
-- can judge the local hour. record_refill() already clears the timestamp, so a
-- medication that runs low again after a refill is warned about again.
drop view if exists v_inventory_status;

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
  i.low_stock_notified_at,
  p.timezone as owner_timezone,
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
join profiles    p on p.id = m.owner_id
left join lateral (
  select
    case
      when m.regimen_type = 'interval' and m.interval_hours > 0
        then 24.0 / m.interval_hours
      when m.regimen_type = 'alternate_day'
        then (select count(*) from schedule_entries se where se.medication_id = m.id) / 2.0
      else (select count(*) from schedule_entries se where se.medication_id = m.id)::numeric
    end as doses_per_day
) doses on true
where m.is_active;

comment on view v_inventory_status is
  'Remaining supply with derived days-remaining and low-stock state (FR-35, FR-37). Stopped medications are excluded — they consume nothing.';
