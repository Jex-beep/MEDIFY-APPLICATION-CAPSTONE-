-- Medify — iteration 5, migration 2: supply RPCs (plan D3, D5)
--
-- Fixes C27 (record_refill logged the new total as the change, accepted fractions and
-- huge numbers, took no lock and could not tell a first count from a refill), C28 (no
-- client path set the warning threshold) and C29 (the server read "low", then claimed
-- the warning in a separate unlocked write, so a refill in between was stamped as
-- warned and the next low supply was never reported).
--
-- Custom SQLSTATEs: MDO01 medicine not found or not the caller's; MDV01 invalid value.
--
-- Lock order is always medication -> dose -> inventory. These functions take no dose
-- lock: they lock the medication, then the inventory row.

-- ---------------------------------------------------------------------------
-- D3. Record how many the user has now (FR-36, FR-38)
-- ---------------------------------------------------------------------------

-- The count is absolute, so a retry or a double tap is harmless. The first count starts
-- tracking (reason 'adjustment'); later counts are refills. Every count is logged with
-- its date, because a count is a dated refill record (FR-38).
create or replace function record_refill(
  p_medication_id uuid,
  p_units         numeric
)
returns inventory
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_row   inventory;
  v_first boolean;
begin
  if p_units is null or p_units <> trunc(p_units) or p_units < 0 or p_units > 9999 then
    raise exception 'count must be a whole number from 0 to 9999' using errcode = 'MDV01';
  end if;

  -- Lock order: medication -> inventory.
  perform 1 from medications
   where id = p_medication_id and owner_id = auth.uid() for update;
  if not found then
    raise exception 'medication not found' using errcode = 'MDO01';
  end if;

  select * into v_row from inventory where medication_id = p_medication_id for update;
  if not found then
    insert into inventory (medication_id) values (p_medication_id)
    on conflict (medication_id) do nothing;
    select * into v_row from inventory where medication_id = p_medication_id for update;
  end if;

  v_first := v_row.last_refill_at is null;

  update inventory
     set remaining_units       = p_units,
         last_refill_at        = now(),
         low_stock_notified_at = null
   where medication_id = p_medication_id;

  insert into inventory_transactions (medication_id, delta, reason)
  values (p_medication_id, p_units - v_row.remaining_units,
          case when v_first then 'adjustment' else 'refill' end::inventory_reason);

  select * into v_row from inventory where medication_id = p_medication_id;
  return v_row;
end;
$$;

comment on function record_refill(uuid, numeric) is
  'FR-36/38: sets the count the user has now. First count = adjustment, then refills. MDV01 / MDO01.';

-- ---------------------------------------------------------------------------
-- D3. The warning threshold, per medicine (FR-35)
-- ---------------------------------------------------------------------------

create or replace function set_supply_threshold(p_medication_id uuid, p_days int)
returns inventory
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_row    inventory;
  v_is_low boolean;
begin
  if p_days is null or p_days < 1 or p_days > 14 then
    raise exception 'threshold must be 1 to 14 days' using errcode = 'MDV01';
  end if;

  -- Lock order: medication -> inventory.
  perform 1 from medications
   where id = p_medication_id and owner_id = auth.uid() for update;
  if not found then
    raise exception 'medication not found' using errcode = 'MDO01';
  end if;

  select * into v_row from inventory where medication_id = p_medication_id for update;
  if not found then
    raise exception 'medication not found' using errcode = 'MDO01';
  end if;

  select s.is_low into v_is_low
    from supply_status(supply_doses_per_day(p_medication_id), v_row.remaining_units,
                       p_days, v_row.last_refill_at is not null) s;

  -- Still low: keep the stamp, so no second warning goes out. No longer low: clear it, so
  -- the next time it runs low the user is warned again.
  update inventory
     set refill_threshold_days = p_days,
         low_stock_notified_at = case when v_is_low then low_stock_notified_at end
   where medication_id = p_medication_id
  returning * into v_row;
  return v_row;
end;
$$;

comment on function set_supply_threshold(uuid, int) is
  'FR-35: how many days before it runs out the user is warned (1-14). MDV01 / MDO01.';

-- ---------------------------------------------------------------------------
-- D5. The server's race-safe claim (C29, C30, C31)
-- ---------------------------------------------------------------------------

-- Locks the medicine and its supply, re-checks everything, and claims the warning in one
-- transaction. A refill that lands first is seen here, so it is never stamped as warned.
create or replace function claim_low_stock_warning(
  p_medication_id uuid,
  p_now           timestamptz default now()
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  m      medications;
  v_inv  inventory;
  v_dpd  numeric;
  s      record;
  v_tz   text;
  v_hour int;
  v_from int;
  v_to   int;
begin
  -- A caller may move the clock back (tests), never forward.
  p_now := least(coalesce(p_now, now()), now());

  -- Lock order: medication -> inventory.
  select * into m from medications where id = p_medication_id for update;
  if not found then
    return jsonb_build_object('claimed', false, 'reason', 'not_found');
  end if;
  select * into v_inv from inventory where medication_id = p_medication_id for update;
  if not found then
    return jsonb_build_object('claimed', false, 'reason', 'not_found');
  end if;

  if m.stopped_at is not null then
    return jsonb_build_object('claimed', false, 'reason', 'inactive');
  end if;
  if not exists (select 1 from account_status a
                  where a.account_id = m.owner_id and a.state = 'active') then
    return jsonb_build_object('claimed', false, 'reason', 'owner_inactive');
  end if;

  v_dpd := supply_doses_per_day(m.id);
  select * into s from supply_status(v_dpd, v_inv.remaining_units, v_inv.refill_threshold_days,
                                     v_inv.last_refill_at is not null);
  if not s.is_low then
    return jsonb_build_object('claimed', false, 'reason', 'not_low');
  end if;
  if v_inv.low_stock_notified_at is not null then
    return jsonb_build_object('claimed', false, 'reason', 'already_notified');
  end if;

  -- Quiet hours, with the same wrap rule as isWithinQuietHours in the server.
  select coalesce(p.timezone, 'Asia/Manila') into v_tz from profiles p where p.id = m.owner_id;
  select t.low_stock_from_hour, t.low_stock_to_hour into v_from, v_to
    from system_timing t where t.id;
  v_hour := extract(hour from p_now at time zone coalesce(v_tz, 'Asia/Manila'))::int;
  if not (case when v_from <= v_to then v_hour >= v_from and v_hour < v_to
               else v_hour >= v_from or v_hour < v_to end) then
    return jsonb_build_object('claimed', false, 'reason', 'quiet_hours');
  end if;

  update inventory set low_stock_notified_at = p_now where medication_id = m.id;

  return jsonb_build_object(
    'claimed', true,
    'owner_id', m.owner_id,
    'payload', jsonb_build_object(
      'medication_name', m.name,
      'remaining_units', v_inv.remaining_units::int,
      'days_remaining', s.days_remaining,
      'is_out', s.is_out));
end;
$$;

comment on function claim_low_stock_warning(uuid, timestamptz) is
  'FR-37: claims one refill warning if the medicine is still low, unwarned, active and outside quiet hours. Server only.';

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------

revoke all on function record_refill(uuid, numeric)                  from public, anon;
revoke all on function set_supply_threshold(uuid, int)               from public, anon;
revoke all on function claim_low_stock_warning(uuid, timestamptz)    from public, anon, authenticated;

grant execute on function record_refill(uuid, numeric)               to authenticated;
grant execute on function set_supply_threshold(uuid, int)            to authenticated;
grant execute on function claim_low_stock_warning(uuid, timestamptz) to service_role;
