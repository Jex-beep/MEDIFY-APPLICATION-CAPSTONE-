-- Medify — iteration 5, migration 1: supply tracking (plan D1, D2, D4)
--
-- Fixes C25 (every new medicine starts at 0 units and so read as "low", which would
-- warn about every medicine nobody has counted), C26 (a confirm at 0 clamped the count
-- but logged -1, so Undo then added a unit that was never there), C30 (warnings for
-- accounts that are not active), C32 (as-needed medicines are never low; now explicit)
-- and C34 (inventory was not in the realtime publication).
--
-- Lock order is always medication -> dose -> inventory. confirm_dose, withdraw_dose and
-- skip_dose lock the medication and then the dose; the triggers below then lock the
-- inventory row. Every supply RPC locks the medication and then the inventory row.

-- ---------------------------------------------------------------------------
-- D1. Backfill and checks: one unit is one dose, a whole number from 0 to 9999
-- ---------------------------------------------------------------------------

update inventory set remaining_units = least(floor(remaining_units), 9999)
 where remaining_units <> least(floor(remaining_units), 9999);

-- "Tracked" means counted at least once. A positive count from before this iteration was
-- a count, so it is treated as one.
update inventory set last_refill_at = updated_at
 where last_refill_at is null and remaining_units > 0;

alter table inventory
  add constraint inventory_whole_units_ck check (remaining_units = trunc(remaining_units)),
  add constraint inventory_max_units_ck   check (remaining_units <= 9999);

-- ---------------------------------------------------------------------------
-- D1. Helpers shared by the views and the server claim
-- ---------------------------------------------------------------------------

-- Scheduled doses per day, or null when there is no estimate: stopped, as needed, or no
-- times. Invoker rights, so a user only ever counts their own schedule.
create or replace function supply_doses_per_day(p_medication_id uuid)
returns numeric
language sql
stable
set search_path = public, pg_temp
as $$
  select nullif(
    case
      when m.stopped_at is not null or m.is_as_needed then null
      when m.regimen_type = 'interval' and m.interval_hours > 0 then 24.0 / m.interval_hours
      when m.regimen_type = 'alternate_day'
        then (select count(*) from schedule_entries se where se.medication_id = m.id) / 2.0
      else (select count(*) from schedule_entries se where se.medication_id = m.id)::numeric
    end, 0)
  from medications m
  where m.id = p_medication_id;
$$;

-- Days left, running low and run out. "Low" includes exactly N days left, so the user
-- gets the full N days of notice. Untracked rows are never low or out (C25), and a
-- medicine with no estimate (as needed) is never low, only out (C32).
create or replace function supply_status(
  p_doses_per_day numeric,
  p_remaining     numeric,
  p_threshold     int,
  p_tracked       boolean
)
returns table (days_remaining numeric, is_low boolean, is_out boolean)
language sql
immutable
set search_path = public, pg_temp
as $$
  select
    case when p_doses_per_day is not null then round(p_remaining / p_doses_per_day, 1) end,
    coalesce(p_tracked and p_doses_per_day is not null
             and p_remaining <= p_doses_per_day * p_threshold, false),
    coalesce(p_tracked and p_remaining = 0, false);
$$;

-- ---------------------------------------------------------------------------
-- D2. Stock follows the dose log exactly (C26)
-- ---------------------------------------------------------------------------

-- A confirm takes one unit, or nothing at 0. Only the real change is logged, so an Undo
-- gives back exactly what this dose took. A dose is never blocked by the count.
create or replace function decrement_inventory_on_confirm()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_before numeric;
  v_after  numeric;
begin
  -- Lock order: medication -> dose (held by the caller) -> inventory.
  if new.status = 'confirmed' and (old.status is distinct from 'confirmed') then
    select remaining_units into v_before from inventory
     where medication_id = new.medication_id for update;
    if found then
      v_after := greatest(0, v_before - 1);
      if v_after <> v_before then
        update inventory set remaining_units = v_after where medication_id = new.medication_id;
        insert into inventory_transactions (medication_id, delta, reason, dose_event_id)
        values (new.medication_id, v_after - v_before, 'dose_confirmed', new.id);
      end if;
    end if;
  end if;
  return new;
end;
$$;

-- The as-needed path: a dose inserted already confirmed.
create or replace function decrement_inventory_on_insert_confirm()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_before numeric;
  v_after  numeric;
begin
  -- Lock order: medication -> dose -> inventory.
  if new.status = 'confirmed' then
    select remaining_units into v_before from inventory
     where medication_id = new.medication_id for update;
    if found then
      v_after := greatest(0, v_before - 1);
      if v_after <> v_before then
        update inventory set remaining_units = v_after where medication_id = new.medication_id;
        insert into inventory_transactions (medication_id, delta, reason, dose_event_id)
        values (new.medication_id, v_after - v_before, 'dose_confirmed', new.id);
      end if;
    end if;
  end if;
  return new;
end;
$$;

-- Undo gives back this dose's net take: 0 when its confirm found nothing to take.
create or replace function increment_inventory_on_withdraw()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_taken numeric;
begin
  -- Lock order: medication -> dose (held by withdraw_dose) -> inventory.
  if old.status = 'confirmed' and new.status = 'pending' then
    perform 1 from inventory where medication_id = new.medication_id for update;
    if not found then
      return new;
    end if;
    select -coalesce(sum(t.delta), 0) into v_taken
      from inventory_transactions t
     where t.dose_event_id = new.id and t.reason in ('dose_confirmed', 'dose_unconfirmed');
    if v_taken > 0 then
      update inventory set remaining_units = remaining_units + v_taken
       where medication_id = new.medication_id;
      insert into inventory_transactions (medication_id, delta, reason, dose_event_id)
      values (new.medication_id, v_taken, 'dose_unconfirmed', new.id);
    end if;
  end if;
  return new;
end;
$$;

revoke all on function decrement_inventory_on_confirm()        from public, anon, authenticated;
revoke all on function decrement_inventory_on_insert_confirm() from public, anon, authenticated;
revoke all on function increment_inventory_on_withdraw()       from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- D4. The client's view of supply
-- ---------------------------------------------------------------------------

create view v_supply
with (security_invoker = true)
as
select
  m.id as medication_id,
  m.owner_id,
  m.name,
  m.dosage,
  m.form,
  m.is_as_needed,
  m.stopped_at,
  i.remaining_units::int as remaining_units,
  i.refill_threshold_days,
  i.last_refill_at,
  i.last_refill_at is not null as is_tracked,
  dpd.doses_per_day,
  s.days_remaining,
  s.is_low,
  s.is_out
from inventory i
join medications m on m.id = i.medication_id
cross join lateral (select supply_doses_per_day(m.id) as doses_per_day) dpd
cross join lateral supply_status(dpd.doses_per_day, i.remaining_units,
                                 i.refill_threshold_days, i.last_refill_at is not null) s;

comment on view v_supply is
  'FR-35/36: one row per medicine with its count, days left and low/out state. Owner only (RLS through security_invoker).';

-- ---------------------------------------------------------------------------
-- D4. The scheduler's view, recreated (C25, C30, C32)
-- ---------------------------------------------------------------------------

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
  dpd.doses_per_day,
  s.days_remaining,
  s.is_low as is_low_stock,
  i.last_refill_at is not null as is_tracked
from inventory i
join medications    m on m.id = i.medication_id
join profiles       p on p.id = m.owner_id
join account_status a on a.account_id = m.owner_id and a.state = 'active'
cross join lateral (select supply_doses_per_day(m.id) as doses_per_day) dpd
cross join lateral supply_status(dpd.doses_per_day, i.remaining_units,
                                 i.refill_threshold_days, i.last_refill_at is not null) s
where m.is_active;

comment on view v_inventory_status is
  'FR-37: supply per active medicine of an active account. Untracked and as-needed rows are never low.';

revoke all on v_supply, v_inventory_status from anon;
revoke all on function supply_doses_per_day(uuid) from public, anon;
revoke all on function supply_status(numeric, numeric, int, boolean) from public, anon;
grant execute on function supply_doses_per_day(uuid) to authenticated, service_role;
grant execute on function supply_status(numeric, numeric, int, boolean) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- D4. Realtime: a refill on one device reaches the others (C34)
-- ---------------------------------------------------------------------------

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables
                      where pubname = 'supabase_realtime' and schemaname = 'public'
                        and tablename = 'inventory') then
    alter publication supabase_realtime add table public.inventory;
  end if;
end
$$;
