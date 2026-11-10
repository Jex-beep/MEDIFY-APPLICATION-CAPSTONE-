-- Medify — supply verification, part 1 (iteration 5: S1-S5)
--
-- Helpers, untracked medicines, counts and refills, stock movement (including a late confirm
-- through confirm_dose) and as-needed doses. Every check raises on failure. Uses its own fixed
-- users, deleted and recreated on each run:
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
-- S1. Helpers: the same cases as src/domain/supply.test.ts
-- ---------------------------------------------------------------------------
do $$
declare
  v_sol uuid := '88888888-8888-8888-8888-888888888888';
  v_daily uuid; v_int uuid; v_alt uuid; v_prn uuid; v_stop uuid;
  r record;
begin
  raise notice '--- S1 helpers ---';
  perform pg_temp.act_as(v_sol);
  v_daily := pg_temp.save(pg_temp.daily('S1 Daily', array['08:00', '20:00']));
  v_int := pg_temp.save('{"name":"S1 Interval","dosage":"500 mg","form":"capsule","meal_requirement":"none",
    "priority":"medium","regimen":{"type":"interval","intervalHours":8,"firstDoseTime":"06:00"}}');
  v_alt := pg_temp.save(jsonb_build_object('name', 'S1 Alternate', 'dosage', '1 mg', 'form', 'tablet',
    'meal_requirement', 'none', 'priority', 'low', 'regimen', jsonb_build_object('type', 'alternateDay',
    'startDate', to_char(current_date, 'YYYY-MM-DD'),
    'slots', '[{"timing":{"kind":"fixed","time":"09:00"}}]'::jsonb)));
  v_prn := pg_temp.save('{"name":"S1 AsNeeded","dosage":"500 mg","form":"tablet","meal_requirement":"none",
    "priority":"medium","regimen":{"type":"asNeeded"}}');
  v_stop := pg_temp.save(pg_temp.daily('S1 Stopped', array['08:00']));
  perform stop_medicine(v_stop);
  reset role;

  if supply_doses_per_day(v_daily) <> 2 or supply_doses_per_day(v_int) <> 3
     or supply_doses_per_day(v_alt) <> 0.5 or supply_doses_per_day(v_prn) is not null
     or supply_doses_per_day(v_stop) is not null then
    raise exception 'FAIL S1: doses per day % % % % %', supply_doses_per_day(v_daily),
      supply_doses_per_day(v_int), supply_doses_per_day(v_alt), supply_doses_per_day(v_prn),
      supply_doses_per_day(v_stop);
  end if;
  raise notice 'PASS S1: doses per day daily 2, interval 3, alternate 0.5, as-needed null, stopped null';

  for r in select * from (values
    (4, 2, 3, true, true, false), (7, 2, 3, true, false, false), (6, 2, 3, true, true, false),
    (4, 2, 3, false, false, false), (0, 2, 3, true, true, true)) t (rem, dpd, th, tracked, low, out_)
  loop
    if (select s.is_low from supply_status(r.dpd, r.rem, r.th, r.tracked) s) <> r.low
       or (select s.is_out from supply_status(r.dpd, r.rem, r.th, r.tracked) s) <> r.out_ then
      raise exception 'FAIL S1: supply_status(%, %, %, %)', r.dpd, r.rem, r.th, r.tracked;
    end if;
  end loop;
  if (select s.days_remaining from supply_status(2, 4, 3, true) s) <> 2
     or (select s.days_remaining from supply_status(null, 4, 3, true) s) is not null
     or (select s.is_low from supply_status(null, 0, 3, true) s) then
    raise exception 'FAIL S1: days remaining or as-needed state';
  end if;
  raise notice 'PASS S1: supply_status table (low includes exactly N days; untracked never low)';
end $$;

-- ---------------------------------------------------------------------------
-- S2. A new medicine is untracked and never low (C25)
-- S3. record_refill (C27)
-- ---------------------------------------------------------------------------
do $$
declare
  v_sol  uuid := '88888888-8888-8888-8888-888888888888';
  v_tess uuid := '99999999-9999-9999-9999-999999999999';
  v_med  uuid;
  v_last record;
begin
  raise notice '--- S2 untracked, S3 record_refill ---';
  perform pg_temp.act_as(v_sol);
  v_med := pg_temp.save(pg_temp.daily('S3 Count', array['08:00', '20:00']));
  if (select is_tracked or is_low or is_out from v_supply where medication_id = v_med) then
    raise exception 'FAIL S2: a new medicine is tracked, low or out in v_supply';
  end if;
  reset role;
  if (select is_low_stock from v_inventory_status where medication_id = v_med) then
    raise exception 'FAIL S2: a new medicine is low in v_inventory_status';
  end if;
  raise notice 'PASS S2: a new medicine is untracked, not low, not out';

  perform pg_temp.act_as(v_sol);
  perform record_refill(v_med, 30);
  select delta, reason into v_last from inventory_transactions
   where medication_id = v_med order by created_at desc limit 1;
  if v_last.reason <> 'adjustment' or v_last.delta <> 30 or pg_temp.units(v_med) <> 30 then
    raise exception 'FAIL S3: first count gave % %', v_last.reason, v_last.delta;
  end if;
  reset role;
  update inventory set low_stock_notified_at = now() where medication_id = v_med;
  perform pg_temp.act_as(v_sol);
  perform record_refill(v_med, 50);
  select delta, reason into v_last from inventory_transactions
   where medication_id = v_med and reason = 'refill';
  if v_last.delta <> 20 or pg_temp.units(v_med) <> 50
     or (select low_stock_notified_at from inventory where medication_id = v_med) is not null then
    raise exception 'FAIL S3: refill gave % %', v_last.reason, v_last.delta;
  end if;
  raise notice 'PASS S3: first count = adjustment +30, refill = refill +20, notified stamp cleared';

  perform pg_temp.expect_error(format('select record_refill(%L, 2.5)', v_med), 'MDV01', 'S3 fraction');
  perform pg_temp.expect_error(format('select record_refill(%L, -1)', v_med), 'MDV01', 'S3 negative');
  perform pg_temp.expect_error(format('select record_refill(%L, 10000)', v_med), 'MDV01', 'S3 too many');
  perform pg_temp.expect_error(format('select record_refill(%L, null)', v_med), 'MDV01', 'S3 null');
  perform pg_temp.act_as(v_tess);
  perform pg_temp.expect_error(format('select record_refill(%L, 5)', v_med), 'MDO01', 'S3 companion counts');
  reset role;
  if pg_temp.units(v_med) <> 50 or pg_temp.tx_count(v_med) <> 2 then
    raise exception 'FAIL S3: a refused count changed the supply';
  end if;
  raise notice 'PASS S3: refused counts change nothing';
end $$;

-- ---------------------------------------------------------------------------
-- S4. Stock movement (C26), S5. As-needed insert
-- ---------------------------------------------------------------------------
do $$
declare
  v_sol uuid := '88888888-8888-8888-8888-888888888888';
  v_med uuid; v_a uuid; v_b uuid; n0 int;
begin
  raise notice '--- S4 movement, S5 as-needed ---';
  -- Confirm -1, Undo +1, re-confirm -1.
  v_med := pg_temp.mk_med(v_sol, 'S4 Move');
  v_a := pg_temp.mk_dose(v_med, now() + interval '10 minutes');
  update inventory set remaining_units = 10, last_refill_at = now() where medication_id = v_med;
  perform pg_temp.act_as(v_sol);
  perform confirm_dose(v_a);
  if pg_temp.units(v_med) <> 9 then raise exception 'FAIL S4: confirm gave %', pg_temp.units(v_med); end if;
  perform withdraw_dose(v_a);
  if pg_temp.units(v_med) <> 10 then raise exception 'FAIL S4: undo gave %', pg_temp.units(v_med); end if;
  perform confirm_dose(v_a);
  if pg_temp.units(v_med) <> 9 then raise exception 'FAIL S4: re-confirm gave %', pg_temp.units(v_med); end if;
  raise notice 'PASS S4: confirm -1, Undo +1, re-confirm after Undo -1';

  -- Skip 0; missed -> late confirm -1.
  reset role;
  v_med := pg_temp.mk_med(v_sol, 'S4 Skip');
  v_a := pg_temp.mk_dose(v_med, now() + interval '10 minutes');
  update inventory set remaining_units = 5, last_refill_at = now() where medication_id = v_med;
  perform pg_temp.act_as(v_sol);
  perform skip_dose(v_a);
  reset role;
  v_b := pg_temp.mk_dose(v_med, now() - interval '3 hours');
  update dose_events set status = 'missed' where id = v_b;
  update dose_events set status = 'confirmed', confirmed_at = now(), confirmed_late = true where id = v_b;
  if pg_temp.units(v_med) <> 4 then
    raise exception 'FAIL S4: skip then late confirm gave %', pg_temp.units(v_med);
  end if;
  raise notice 'PASS S4: skip 0, missed -> late confirm -1';

  -- At 0: the dose is recorded, the count stays 0, no transaction; Undo -> still 0.
  v_med := pg_temp.mk_med(v_sol, 'S4 Zero');
  v_a := pg_temp.mk_dose(v_med, now() + interval '10 minutes');
  update inventory set remaining_units = 0, last_refill_at = now() where medication_id = v_med;
  n0 := pg_temp.tx_count(v_med);
  perform pg_temp.act_as(v_sol);
  perform confirm_dose(v_a);
  if (select status from dose_events where id = v_a) <> 'confirmed' or pg_temp.units(v_med) <> 0
     or pg_temp.tx_count(v_med) <> n0 then
    raise exception 'FAIL S4: confirm at 0';
  end if;
  perform withdraw_dose(v_a);
  if pg_temp.units(v_med) <> 0 then raise exception 'FAIL S4: undo at 0 gave %', pg_temp.units(v_med); end if;
  raise notice 'PASS S4: confirm at 0 records the dose, count stays 0, no tx; Undo -> 0';

  -- Clamp case: count 1, A confirmed (0), B confirmed (0, no tx), withdraw A -> 1, B -> 1.
  reset role;
  v_med := pg_temp.mk_med(v_sol, 'S4 Clamp');
  v_a := pg_temp.mk_dose(v_med, now() + interval '10 minutes');
  v_b := pg_temp.mk_dose(v_med, now() + interval '20 minutes');
  update inventory set remaining_units = 1, last_refill_at = now() where medication_id = v_med;
  perform pg_temp.act_as(v_sol);
  perform confirm_dose(v_a);
  reset role;
  update dose_events set status = 'confirmed', confirmed_at = now() where id = v_b;
  if pg_temp.units(v_med) <> 0 or exists (select 1 from inventory_transactions where dose_event_id = v_b) then
    raise exception 'FAIL S4 clamp: second confirm at 0 logged a change';
  end if;
  update dose_events set status = 'pending', confirmed_at = null where id = v_a;
  if pg_temp.units(v_med) <> 1 then raise exception 'FAIL S4 clamp: withdraw A gave %', pg_temp.units(v_med); end if;
  update dose_events set status = 'pending', confirmed_at = null where id = v_b;
  if pg_temp.units(v_med) <> 1 then raise exception 'FAIL S4 clamp: withdraw B gave %', pg_temp.units(v_med); end if;
  raise notice 'PASS S4 clamp: 1 -> A 0 -> B 0 (no tx) -> undo A 1 -> undo B still 1';

  -- S5: a confirmed row inserted directly (the as-needed path) takes one and logs it.
  v_med := pg_temp.mk_med(v_sol, 'S5 AsNeeded');
  update inventory set remaining_units = 3, last_refill_at = now() where medication_id = v_med;
  v_a := pg_temp.mk_dose(v_med, now(), 'confirmed');
  if pg_temp.units(v_med) <> 2
     or not exists (select 1 from inventory_transactions where dose_event_id = v_a and delta = -1) then
    raise exception 'FAIL S5: confirmed insert gave %', pg_temp.units(v_med);
  end if;
  raise notice 'PASS S5: a confirmed insert takes one and logs -1';
end $$;

-- ---------------------------------------------------------------------------
-- S4b. A late confirm through confirm_dose (C26), independent of midnight
-- ---------------------------------------------------------------------------
-- confirm_dose has no clock parameter, and its late deadline is the start of the owner's next
-- local day. So for this check Sol's timezone is one where it is now about midday: the
-- deadline is then hours away whenever this runs.
do $$
declare
  v_sol  uuid := '88888888-8888-8888-8888-888888888888';
  v_zone text;
  v_med  uuid;
  v_d    uuid;
  r      dose_events;
begin
  raise notice '--- S4b late confirm ---';
  select z.name into v_zone from pg_timezone_names z
   where extract(hour from now() at time zone z.name) between 11 and 12
   order by z.name limit 1;
  if v_zone is null then
    raise exception 'FAIL S4b: no timezone at midday right now';
  end if;
  update profiles set timezone = v_zone where id = v_sol;
  v_med := pg_temp.mk_med(v_sol, 'S4b Late');
  v_d := pg_temp.mk_dose(v_med, now() - interval '20 minutes');
  update dose_events set status = 'missed' where id = v_d;
  update inventory set remaining_units = 5, last_refill_at = now() where medication_id = v_med;
  perform pg_temp.act_as(v_sol);
  perform pg_temp.expect_error(format('select confirm_dose(%L)', v_d), 'MDL02', 'S4b late without the flag');
  r := confirm_dose(v_d, true);
  reset role;
  if not r.confirmed_late or pg_temp.units(v_med) <> 4
     or not exists (select 1 from inventory_transactions where dose_event_id = v_d and delta = -1) then
    raise exception 'FAIL S4b: late confirm gave % with % left', r.status, pg_temp.units(v_med);
  end if;
  update profiles set timezone = 'Asia/Manila' where id = v_sol;
  raise notice 'PASS S4b: missed -> confirm_dose(late) records it late and takes one (zone %)', v_zone;
  raise notice '--- supply verification part 1 passed ---';
end $$;

delete from auth.users where id in (
  '88888888-8888-8888-8888-888888888888', '99999999-9999-9999-9999-999999999999');
