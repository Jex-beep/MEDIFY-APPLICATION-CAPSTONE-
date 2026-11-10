-- Medify — supply verification, part 2 (iteration 5: S6-S10)
--
-- The warning threshold, the views, the server claim, attacks, and grants. Recreates the
-- part-1 users with a fresh active pairing Sol -> Tess. Every check raises on failure.
--   8888... Sol   +639170009101  primary user
--   9999... Tess  +639170009102  Sol's companion (active pairing)

set timezone to 'Asia/Manila';

delete from auth.users where id in (
  '88888888-8888-8888-8888-888888888888', '99999999-9999-9999-9999-999999999999');

create function pg_temp.mk_user(p_id uuid, p_phone text, p_name text)
returns void language plpgsql as $$
begin
  insert into auth.users (
    instance_id, id, aud, role, phone, phone_confirmed_at, encrypted_password,
    created_at, updated_at, raw_app_meta_data, raw_user_meta_data, is_super_admin,
    confirmation_token, recovery_token, email_change, email_change_token_new,
    email_change_token_current, phone_change, phone_change_token, reauthentication_token
  ) values (
    '00000000-0000-0000-0000-000000000000', p_id, 'authenticated', 'authenticated',
    p_phone, now(), crypt('password123', gen_salt('bf')), now(), now(),
    '{"provider":"phone","providers":["phone"]}',
    jsonb_build_object('display_name', p_name, 'timezone', 'Asia/Manila'), false,
    '', '', '', '', '', '', '', '');
end $$;

create function pg_temp.act_as(p_id uuid)
returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_id, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;

create function pg_temp.expect_error(p_sql text, p_state text, p_label text)
returns void language plpgsql as $$
begin
  execute p_sql;
  raise exception 'FAIL %: no error (expected %)', p_label, p_state;
exception when others then
  if sqlerrm like 'FAIL %' then raise; end if;
  if sqlstate <> p_state then
    raise exception 'FAIL %: got % (%) expected %', p_label, sqlstate, sqlerrm, p_state;
  end if;
  raise notice 'PASS %', p_label;
end $$;

create function pg_temp.expect_no_write(p_sql text, p_label text)
returns void language plpgsql as $$
declare n int;
begin
  execute p_sql;
  get diagnostics n = row_count;
  if n <> 0 then
    raise exception 'FAIL %: % row(s) changed', p_label, n;
  end if;
  raise notice 'PASS % (0 rows)', p_label;
exception when insufficient_privilege then
  raise notice 'PASS % (refused)', p_label;
end $$;

create function pg_temp.mk_med(p_owner uuid, p_name text, p_priority priority_level default 'high')
returns uuid language sql as $$
  insert into medications (owner_id, name, dosage, form, regimen_type, priority, meal_requirement,
                           starts_on, regimen_effective_from)
  values (p_owner, p_name, '1 mg', 'tablet', 'daily', p_priority, 'none',
          current_date - 30, now() - interval '30 days')
  returning id;
$$;

create function pg_temp.mk_dose(p_med uuid, p_at timestamptz, p_status dose_status default 'pending')
returns uuid language sql as $$
  insert into dose_events (medication_id, owner_id, scheduled_for, schedule_kind, status, confirmed_at)
  values (p_med, '00000000-0000-0000-0000-000000000000', p_at, 'clock', p_status,
          case when p_status = 'confirmed' then now() end)
  returning id;
$$;

-- save_medicine as the current caller; returns the medication id.
create function pg_temp.save(p jsonb) returns uuid language sql as $$
  select (save_medicine(p) ->> 'medication_id')::uuid;
$$;

create function pg_temp.daily(p_name text, p_times text[]) returns jsonb language sql as $$
  select jsonb_build_object('name', p_name, 'dosage', '500 mg', 'form', 'tablet',
    'meal_requirement', 'none', 'priority', 'medium', 'regimen', jsonb_build_object(
      'type', 'daily', 'slots', (select jsonb_agg(jsonb_build_object('timing',
        jsonb_build_object('kind', 'fixed', 'time', t))) from unnest(p_times) t)));
$$;

create function pg_temp.units(p_med uuid) returns numeric language sql as $$
  select remaining_units from inventory where medication_id = p_med;
$$;

create function pg_temp.tx_count(p_med uuid) returns int language sql as $$
  select count(*)::int from inventory_transactions where medication_id = p_med;
$$;

-- The most recent past moment at hh:00 in Manila.
create function pg_temp.manila(p_hour int) returns timestamptz language sql as $$
  select case when t > now() then t - interval '1 day' else t end
  from (select (date_trunc('day', now() at time zone 'Asia/Manila')
                + make_interval(hours => p_hour)) at time zone 'Asia/Manila' as t) x;
$$;

-- ---------------------------------------------------------------------------
-- Fixtures: Sol, and Tess as Sol's active companion
-- ---------------------------------------------------------------------------
do $$
begin
  perform pg_temp.mk_user('88888888-8888-8888-8888-888888888888', '639170009101', 'Sol');
  perform pg_temp.mk_user('99999999-9999-9999-9999-999999999999', '639170009102', 'Tess');
  with p as (
    insert into pairings (primary_user_id, companion_id, invited_phone, status, responded_at, active_since)
    values ('88888888-8888-8888-8888-888888888888', '99999999-9999-9999-9999-999999999999',
            '+639170009102', 'active', now() - interval '1 day', now() - interval '1 day')
    returning id, primary_user_id, companion_id)
  insert into pairing_signals (pairing_id, primary_user_id, companion_id)
  select id, primary_user_id, companion_id from p;
end $$;

-- ---------------------------------------------------------------------------
-- S6. Threshold (C28), S7. Views (C30, C32)
-- ---------------------------------------------------------------------------
do $$
declare
  v_sol  uuid := '88888888-8888-8888-8888-888888888888';
  v_tess uuid := '99999999-9999-9999-9999-999999999999';
  v_med  uuid; v_prn uuid; v_stop uuid;
begin
  raise notice '--- S6 threshold, S7 views ---';
  perform pg_temp.act_as(v_sol);
  v_med := pg_temp.save(pg_temp.daily('S6 Threshold', array['08:00', '20:00']));
  perform record_refill(v_med, 4);
  perform pg_temp.expect_error(format('select set_supply_threshold(%L, 0)', v_med), 'MDV01', 'S6 zero days');
  perform pg_temp.expect_error(format('select set_supply_threshold(%L, 15)', v_med), 'MDV01', 'S6 15 days');
  perform pg_temp.expect_error(format('select set_supply_threshold(%L, null)', v_med), 'MDV01', 'S6 null');
  reset role;
  update inventory set low_stock_notified_at = now() where medication_id = v_med;
  perform pg_temp.act_as(v_sol);
  if (set_supply_threshold(v_med, 7)).refill_threshold_days <> 7
     or (select low_stock_notified_at from inventory where medication_id = v_med) is null then
    raise exception 'FAIL S6: 7 days while still low should keep the stamp';
  end if;
  perform set_supply_threshold(v_med, 1);
  if (select low_stock_notified_at from inventory where medication_id = v_med) is not null then
    raise exception 'FAIL S6: no longer low should clear the stamp';
  end if;
  perform pg_temp.act_as(v_tess);
  perform pg_temp.expect_error(format('select set_supply_threshold(%L, 5)', v_med), 'MDO01', 'S6 companion sets threshold');
  raise notice 'PASS S6: 1-14 only; stamp kept while low, cleared when not';

  perform pg_temp.act_as(v_sol);
  v_prn := pg_temp.save('{"name":"S7 AsNeeded","dosage":"500 mg","form":"tablet","meal_requirement":"none",
    "priority":"medium","regimen":{"type":"asNeeded"}}');
  perform record_refill(v_prn, 1);
  v_stop := pg_temp.save(pg_temp.daily('S7 Stopped', array['08:00']));
  perform record_refill(v_stop, 1);
  perform stop_medicine(v_stop);
  if exists (select 1 from v_supply where medication_id = v_stop and stopped_at is null)
     or (select is_low from v_supply where medication_id = v_prn) then
    raise exception 'FAIL S7: stopped listed as current, or as-needed low in v_supply';
  end if;
  reset role;
  if exists (select 1 from v_inventory_status where medication_id = v_stop)
     or (select is_low_stock from v_inventory_status where medication_id = v_prn) then
    raise exception 'FAIL S7: stopped present or as-needed low in v_inventory_status';
  end if;
  update account_status set state = 'deactivated', changed_at = now() where account_id = v_sol;
  if exists (select 1 from v_inventory_status where owner_id = v_sol) then
    raise exception 'FAIL S7: a deactivated owner is in v_inventory_status';
  end if;
  update account_status set state = 'active', changed_at = now() where account_id = v_sol;
  raise notice 'PASS S7: stopped excluded (v_supply via stopped_at), inactive owner excluded, as-needed never low';
end $$;

-- ---------------------------------------------------------------------------
-- S8. The server claim (C29, C30, C31), as postgres with p_now
-- ---------------------------------------------------------------------------
do $$
declare
  v_sol  uuid := '88888888-8888-8888-8888-888888888888';
  v_med  uuid; v_other uuid; v_untracked uuid;
  v_ten  timestamptz := pg_temp.manila(10);
  v_three timestamptz := pg_temp.manila(3);
  v_hour int := extract(hour from now() at time zone 'Asia/Manila')::int;
  r jsonb;
begin
  raise notice '--- S8 claim ---';
  perform pg_temp.act_as(v_sol);
  v_med := pg_temp.save(pg_temp.daily('S8 Low', array['08:00', '20:00']));
  perform record_refill(v_med, 4);
  v_other := pg_temp.save(pg_temp.daily('S8 Night', array['08:00', '20:00']));
  perform record_refill(v_other, 4);
  v_untracked := pg_temp.save(pg_temp.daily('S8 Untracked', array['08:00', '20:00']));
  perform pg_temp.expect_error(format('select claim_low_stock_warning(%L)', v_med), '42501', 'S8 claim as a user');
  reset role;

  r := claim_low_stock_warning(v_med, v_ten);
  if not (r ->> 'claimed')::boolean or r ->> 'owner_id' <> v_sol::text
     or (r -> 'payload' ->> 'medication_name') <> 'S8 Low'
     or (r -> 'payload' ->> 'remaining_units')::int <> 4
     or (r -> 'payload' ->> 'days_remaining')::numeric <> 2
     or (r -> 'payload' ->> 'is_out')::boolean
     or (select low_stock_notified_at from inventory where medication_id = v_med) <> v_ten then
    raise exception 'FAIL S8: low at 10:00 gave %', r;
  end if;
  r := claim_low_stock_warning(v_med, v_ten);
  if r ->> 'reason' <> 'already_notified' then raise exception 'FAIL S8: second claim gave %', r; end if;
  raise notice 'PASS S8: claimed at 10:00 Manila with the stamp = p_now, then already_notified';

  r := claim_low_stock_warning(v_other, v_three);
  if r ->> 'reason' <> 'quiet_hours'
     or (select low_stock_notified_at from inventory where medication_id = v_other) is not null then
    raise exception 'FAIL S8: 03:00 gave %', r;
  end if;
  raise notice 'PASS S8: 03:00 -> quiet_hours, nothing written';

  r := claim_low_stock_warning(v_untracked, v_ten);
  if r ->> 'reason' <> 'not_low' then raise exception 'FAIL S8: untracked gave %', r; end if;

  -- Race (C29): a refill lands before the claim -> not_low, stamp stays null; low again -> claimed.
  perform pg_temp.act_as(v_sol);
  perform record_refill(v_other, 60);
  reset role;
  r := claim_low_stock_warning(v_other, v_ten);
  if r ->> 'reason' <> 'not_low'
     or (select low_stock_notified_at from inventory where medication_id = v_other) is not null then
    raise exception 'FAIL S8 race: claim after a refill gave %', r;
  end if;
  update inventory set remaining_units = 4 where medication_id = v_other;
  r := claim_low_stock_warning(v_other, v_ten);
  if not (r ->> 'claimed')::boolean then raise exception 'FAIL S8 race: low again gave %', r; end if;
  raise notice 'PASS S8: untracked/not low -> not_low; a refill first is never stamped (C29)';

  -- p_now in the future is clamped to now().
  update inventory set low_stock_notified_at = null where medication_id = v_other;
  if v_hour >= 8 and v_hour < 20 then
    r := claim_low_stock_warning(v_other, now() + interval '1 day');
    if not (r ->> 'claimed')::boolean
       or (select low_stock_notified_at from inventory where medication_id = v_other) > now() then
      raise exception 'FAIL S8: future p_now gave %', r;
    end if;
  else
    -- Unclamped, the next 10:00 would claim; clamped to the quiet night it cannot.
    r := claim_low_stock_warning(v_other, pg_temp.manila(10) + interval '1 day');
    if r ->> 'reason' <> 'quiet_hours' then raise exception 'FAIL S8: future p_now gave %', r; end if;
  end if;
  raise notice 'PASS S8: a future p_now is clamped to now()';

  update inventory set low_stock_notified_at = null where medication_id = v_med;
  update account_status set state = 'deactivated', changed_at = now() where account_id = v_sol;
  r := claim_low_stock_warning(v_med, v_ten);
  if r ->> 'reason' <> 'owner_inactive' then raise exception 'FAIL S8: inactive owner gave %', r; end if;
  update account_status set state = 'active', changed_at = now() where account_id = v_sol;
  perform pg_temp.act_as(v_sol);
  perform stop_medicine(v_med);
  reset role;
  r := claim_low_stock_warning(v_med, v_ten);
  if r ->> 'reason' <> 'inactive' then raise exception 'FAIL S8: stopped gave %', r; end if;
  r := claim_low_stock_warning(gen_random_uuid(), v_ten);
  if r ->> 'reason' <> 'not_found' then raise exception 'FAIL S8: unknown id gave %', r; end if;
  raise notice 'PASS S8: owner_inactive, inactive (stopped), not_found';
end $$;

-- ---------------------------------------------------------------------------
-- S9. Attacks; supply stays private (FR-02, NFR-17, FR-25)
-- ---------------------------------------------------------------------------
do $$
declare
  v_sol  uuid := '88888888-8888-8888-8888-888888888888';
  v_tess uuid := '99999999-9999-9999-9999-999999999999';
  v_med  uuid;
  v_pair uuid;
  v_meds jsonb;
  v_keys text;
begin
  raise notice '--- S9 attacks ---';
  perform pg_temp.act_as(v_sol);
  v_med := pg_temp.save(pg_temp.daily('S9 Private', array['08:00']));
  perform record_refill(v_med, 12);
  perform pg_temp.expect_no_write(format('update inventory set remaining_units = 999 where medication_id = %L', v_med),
    'S9 owner updates inventory directly');
  perform pg_temp.expect_no_write(format('delete from inventory where medication_id = %L', v_med),
    'S9 owner deletes inventory directly');
  perform pg_temp.expect_error(format(
    'insert into inventory_transactions (medication_id, delta, reason) values (%L, 5, ''refill'')', v_med),
    '42501', 'S9 owner inserts a transaction');

  perform pg_temp.act_as(v_tess);
  if exists (select 1 from inventory where medication_id = v_med)
     or exists (select 1 from inventory_transactions where medication_id = v_med)
     or exists (select 1 from v_supply where medication_id = v_med) then
    raise exception 'FAIL S9: the companion can read the supply';
  end if;
  raise notice 'PASS S9: the companion reads 0 rows from inventory, inventory_transactions, v_supply';
  perform pg_temp.expect_error(format('select record_refill(%L, 1)', v_med), 'MDO01', 'S9 companion record_refill');
  perform pg_temp.expect_error(format('select set_supply_threshold(%L, 5)', v_med), 'MDO01', 'S9 companion set_supply_threshold');

  reset role;
  select id into v_pair from pairings where primary_user_id = v_sol and companion_id = v_tess and status = 'active';
  perform pg_temp.act_as(v_tess);
  v_meds := companion_medicines(v_pair);
  select string_agg(distinct k, ',') into v_keys
    from jsonb_array_elements(v_meds) e, jsonb_object_keys(e) k;
  if jsonb_array_length(v_meds) = 0 or v_keys ~ '(remaining|inventory|refill|supply|threshold|stock)' then
    raise exception 'FAIL S9: companion_medicines keys %', v_keys;
  end if;
  raise notice 'PASS S9: companion_medicines has no supply field (%)', v_keys;
  reset role;
  if pg_temp.units(v_med) <> 12 then raise exception 'FAIL S9: the supply changed'; end if;
end $$;

-- ---------------------------------------------------------------------------
-- S10. Grants and publication
-- ---------------------------------------------------------------------------
do $$
begin
  raise notice '--- S10 grants ---';
  if has_function_privilege('anon', 'record_refill(uuid, numeric)', 'execute')
     or has_function_privilege('anon', 'set_supply_threshold(uuid, int)', 'execute')
     or has_function_privilege('anon', 'claim_low_stock_warning(uuid, timestamptz)', 'execute')
     or has_function_privilege('authenticated', 'claim_low_stock_warning(uuid, timestamptz)', 'execute')
     or not has_function_privilege('authenticated', 'record_refill(uuid, numeric)', 'execute')
     or not has_function_privilege('authenticated', 'set_supply_threshold(uuid, int)', 'execute')
     or not has_function_privilege('service_role', 'claim_low_stock_warning(uuid, timestamptz)', 'execute') then
    raise exception 'FAIL S10: supply function grants';
  end if;
  if has_table_privilege('anon', 'v_supply', 'select')
     or has_table_privilege('anon', 'v_inventory_status', 'select') then
    raise exception 'FAIL S10: anon can read a supply view';
  end if;
  if not exists (select 1 from pg_publication_tables
                  where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'inventory') then
    raise exception 'FAIL S10: inventory is not in supabase_realtime';
  end if;
  raise notice 'PASS S10: anon has no supply access, the claim is service_role only, inventory is published';
  raise notice '--- supply verification part 2 passed ---';
end $$;

delete from auth.users where id in (
  '88888888-8888-8888-8888-888888888888', '99999999-9999-9999-9999-999999999999');
