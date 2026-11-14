-- Medify — as-needed verification, part 1 (iteration 9: AN1-AN6)
--
-- The intake table's RLS, recording, replay, refusals, the "recorded recently" question and
-- Undo. Every check raises on failure. Uses its own fixed users, deleted and recreated on
-- each run:
--   cccccccc-...-0001 Nel   +639170009401  primary user, Asia/Manila
--   cccccccc-...-0002 Odie  +639170009402  Nel's companion (active pairing)
--   cccccccc-...-0003 Pia   +639170009403  a stranger

set timezone to 'UTC';

delete from auth.users where id in (
  'cccccccc-0000-4000-8000-000000000001', 'cccccccc-0000-4000-8000-000000000002',
  'cccccccc-0000-4000-8000-000000000003');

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

-- save_medicine as the current caller; returns the medication id.
create function pg_temp.med(p_name text, p_regimen jsonb default '{"type":"asNeeded"}')
returns uuid language sql as $$
  select (save_medicine(jsonb_build_object('name', p_name, 'dosage', '500 mg', 'form', 'tablet',
    'meal_requirement', 'none', 'priority', 'medium', 'regimen', p_regimen)) ->> 'medication_id')::uuid;
$$;

create function pg_temp.units(p_med uuid) returns numeric language sql as $$
  select remaining_units from inventory where medication_id = p_med;
$$;

create function pg_temp.intakes(p_med uuid) returns int language sql as $$
  select count(*)::int from as_needed_intakes where medication_id = p_med;
$$;

-- As the table owner: move an intake into the past (the pin trigger is off for that statement).
create function pg_temp.backdate(p_id uuid, p_by interval) returns void language plpgsql as $$
begin
  alter table as_needed_intakes disable trigger as_needed_intakes_pin;
  update as_needed_intakes set taken_at = taken_at - p_by, created_at = created_at - p_by where id = p_id;
  alter table as_needed_intakes enable trigger as_needed_intakes_pin;
end $$;

do $$
begin
  perform pg_temp.mk_user('cccccccc-0000-4000-8000-000000000001', '639170009401', 'Nel');
  perform pg_temp.mk_user('cccccccc-0000-4000-8000-000000000002', '639170009402', 'Odie');
  perform pg_temp.mk_user('cccccccc-0000-4000-8000-000000000003', '639170009403', 'Pia');
  with p as (
    insert into pairings (primary_user_id, companion_id, invited_phone, status, responded_at, active_since)
    values ('cccccccc-0000-4000-8000-000000000001', 'cccccccc-0000-4000-8000-000000000002',
            '+639170009402', 'active', now() - interval '1 day', now() - interval '1 day')
    returning id, primary_user_id, companion_id)
  insert into pairing_signals (pairing_id, primary_user_id, companion_id)
  select id, primary_user_id, companion_id from p;
end $$;

-- ---------------------------------------------------------------------------
-- AN2. Record, AN3. Replay
-- ---------------------------------------------------------------------------
do $$
declare
  v_nel uuid := 'cccccccc-0000-4000-8000-000000000001';
  v_pia uuid := 'cccccccc-0000-4000-8000-000000000003';
  v_med uuid; v_bare uuid; v_zero uuid; v_other uuid;
  v_req uuid := 'cccccccc-1111-4000-8000-000000000001';
  r jsonb; r2 jsonb; i as_needed_intakes;
begin
  raise notice '--- AN2 record, AN3 replay ---';
  perform pg_temp.act_as(v_nel);
  v_med := pg_temp.med('AN2 Tracked');
  v_bare := pg_temp.med('AN2 Untracked');
  v_zero := pg_temp.med('AN2 Zero');
  v_other := pg_temp.med('AN3 Other');
  perform record_refill(v_med, 20);
  perform record_refill(v_zero, 0);

  r := record_as_needed_dose(v_med, v_req, false, 'mobile', now() - interval '3 days');
  reset role;
  select * into i from as_needed_intakes where id = v_req;
  if i.owner_id <> v_nel or i.medication_id <> v_med or i.taken_at <> now() or i.dosage <> '500 mg'
     or i.source <> 'mobile' or i.withdrawn_at is not null then
    raise exception 'FAIL AN2: stored row %', to_jsonb(i);
  end if;
  if (r ->> 'id')::uuid <> v_req or (r ->> 'medication_id')::uuid <> v_med
     or (r ->> 'taken_at')::timestamptz <> i.taken_at
     or (r ->> 'undo_until')::timestamptz <> i.taken_at + interval '120 minutes'
     or (r ->> 'replayed')::boolean then
    raise exception 'FAIL AN2: result %', r;
  end if;
  raise notice 'PASS AN2 server taken_at (never the client time), dosage snapshot, undo_until = +120 min';
  if pg_temp.units(v_med) <> 19 or (select count(*) from inventory_transactions
       where as_needed_intake_id = v_req and delta = -1 and reason = 'dose_confirmed'
         and dose_event_id is null) <> 1 then
    raise exception 'FAIL AN2: tracked count gave %', pg_temp.units(v_med);
  end if;
  raise notice 'PASS AN2 tracked 20 -> 19 with one linked transaction';

  -- AN3: the same request id again changes nothing.
  perform pg_temp.act_as(v_nel);
  r2 := record_as_needed_dose(v_med, v_req);
  if not (r2 ->> 'replayed')::boolean or r2 - 'replayed' <> r - 'replayed'
     or pg_temp.intakes(v_med) <> 1 or pg_temp.units(v_med) <> 19 then
    raise exception 'FAIL AN3: replay gave % with % left', r2, pg_temp.units(v_med);
  end if;
  raise notice 'PASS AN3 the same request id twice -> one row, one decrement, replayed';
  perform pg_temp.expect_error(format('select record_as_needed_dose(%L, %L)', v_other, v_req), 'MDO01',
    'AN3 the same id for another medicine');
  perform pg_temp.act_as(v_pia);
  perform pg_temp.expect_error(format('select record_as_needed_dose(%L, %L)', pg_temp.med('AN3 Pia'), v_req),
    'MDO01', 'AN3 the same id from another account');

  perform pg_temp.act_as(v_nel);
  perform record_as_needed_dose(v_bare, gen_random_uuid());
  perform record_as_needed_dose(v_zero, gen_random_uuid());
  reset role;
  if pg_temp.intakes(v_bare) <> 1 or pg_temp.intakes(v_zero) <> 1 or pg_temp.units(v_zero) <> 0
     or exists (select 1 from inventory_transactions t
                 where t.medication_id in (v_bare, v_zero) and t.reason = 'dose_confirmed') then
    raise exception 'FAIL AN2: untracked or empty count';
  end if;
  raise notice 'PASS AN2 untracked and count 0 -> recorded, no transaction, never blocked';
end $$;

-- ---------------------------------------------------------------------------
-- AN1. RLS and direct writes
-- ---------------------------------------------------------------------------
do $$
declare
  v_nel uuid := 'cccccccc-0000-4000-8000-000000000001';
  v_req uuid := 'cccccccc-1111-4000-8000-000000000001';
  v_med uuid; n int;
begin
  raise notice '--- AN1 RLS ---';
  select medication_id into v_med from as_needed_intakes where id = v_req;
  if not (select relrowsecurity from pg_class where oid = 'as_needed_intakes'::regclass) then
    raise exception 'FAIL AN1: RLS is off';
  end if;
  perform pg_temp.act_as(v_nel);
  select count(*) into n from as_needed_intakes;
  if n <> 3 then raise exception 'FAIL AN1: the owner reads % of 3', n; end if;
  perform pg_temp.expect_error(format(
    'insert into as_needed_intakes (id, medication_id, owner_id, dosage) values (gen_random_uuid(), %L, %L, ''1'')',
    v_med, v_nel), '42501', 'AN1 direct insert');
  perform pg_temp.expect_no_write(format('update as_needed_intakes set withdrawn_at = now() where id = %L', v_req),
    'AN1 direct update');
  perform pg_temp.expect_no_write(format('delete from as_needed_intakes where id = %L', v_req), 'AN1 direct delete');
  perform pg_temp.act_as('cccccccc-0000-4000-8000-000000000002');
  select count(*) into n from as_needed_intakes;
  if n <> 0 then raise exception 'FAIL AN1: the companion reads % rows directly', n; end if;
  perform pg_temp.act_as('cccccccc-0000-4000-8000-000000000003');
  select count(*) into n from as_needed_intakes where id = v_req;
  if n <> 0 then raise exception 'FAIL AN1: a stranger reads the row'; end if;
  raise notice 'PASS AN1 the owner reads her own; a companion and a stranger read none';
  reset role;
  perform set_config('request.jwt.claims', '', true);
  perform set_config('role', 'anon', true);
  perform pg_temp.expect_error('select count(*) from as_needed_intakes', '42501', 'AN1 anon read');
  reset role;
  -- The pin: even the table owner can only set withdrawn_at, once.
  perform pg_temp.expect_error(format(
    'update as_needed_intakes set taken_at = now() - interval ''1 hour'' where id = %L', v_req), '42501', 'AN1 pin: taken_at');
  perform pg_temp.expect_error(format(
    'update as_needed_intakes set dosage = ''9 g'', withdrawn_at = now() where id = %L', v_req), '42501',
    'AN1 pin: dosage with a withdrawal');
end $$;

-- ---------------------------------------------------------------------------
-- AN4. Refusals
-- ---------------------------------------------------------------------------
do $$
declare
  v_nel uuid := 'cccccccc-0000-4000-8000-000000000001';
  v_prn uuid; v_daily uuid; v_stop uuid; v_soon uuid; n int;
begin
  raise notice '--- AN4 refusals ---';
  perform pg_temp.act_as(v_nel);
  v_prn := pg_temp.med('AN4 Prn');
  v_daily := pg_temp.med('AN4 Daily', '{"type":"daily","slots":[{"timing":{"kind":"fixed","time":"08:00"}}]}');
  v_stop := pg_temp.med('AN4 Stopped');
  v_soon := pg_temp.med('AN4 Tomorrow');
  perform stop_medicine(v_stop);
  reset role;
  update medications set regimen_effective_from = now() + interval '1 day' where id = v_soon;
  select count(*) into n from as_needed_intakes;

  perform pg_temp.act_as('cccccccc-0000-4000-8000-000000000003');
  perform pg_temp.expect_error(format('select record_as_needed_dose(%L, gen_random_uuid())', v_prn), 'MDO01', 'AN4 not the owner');
  perform pg_temp.act_as('cccccccc-0000-4000-8000-000000000002');
  perform pg_temp.expect_error(format('select record_as_needed_dose(%L, gen_random_uuid())', v_prn), 'MDO01', 'AN4 the companion');
  perform pg_temp.act_as(v_nel);
  perform pg_temp.expect_error(format('select record_as_needed_dose(%L, gen_random_uuid())', gen_random_uuid()), 'MDO01', 'AN4 no such medicine');
  perform pg_temp.expect_error(format('select record_as_needed_dose(%L, gen_random_uuid())', v_daily), 'MDR01', 'AN4 a scheduled medicine');
  perform pg_temp.expect_error(format('select record_as_needed_dose(%L, gen_random_uuid())', v_stop), 'MDO02', 'AN4 stopped');
  perform pg_temp.expect_error(format('select record_as_needed_dose(%L, gen_random_uuid())', v_soon), 'MDR01', 'AN4 as-needed from tomorrow');
  perform pg_temp.expect_error(format('select record_as_needed_dose(%L, null)', v_prn), 'MDV01', 'AN4 null request id');
  reset role;
  perform set_config('request.jwt.claims', '', true);
  perform pg_temp.expect_error(format('select record_as_needed_dose(%L, gen_random_uuid())', v_prn), 'MDO01', 'AN4 no caller');
  if (select count(*) from as_needed_intakes) <> n then
    raise exception 'FAIL AN4: a refusal wrote a row';
  end if;
  raise notice 'PASS AN4 no refusal wrote anything';
end $$;

-- ---------------------------------------------------------------------------
-- AN5. Recorded recently
-- ---------------------------------------------------------------------------
do $$
declare
  v_nel uuid := 'cccccccc-0000-4000-8000-000000000001';
  v_med uuid; v_a uuid := gen_random_uuid(); v_b uuid := gen_random_uuid();
  v_at timestamptz; v_detail text; v_state text;
begin
  raise notice '--- AN5 recent ---';
  perform pg_temp.act_as(v_nel);
  v_med := pg_temp.med('AN5 Recent');
  perform record_refill(v_med, 10);
  perform record_as_needed_dose(v_med, v_a);
  reset role;
  perform pg_temp.backdate(v_a, interval '59 minutes');
  select taken_at into v_at from as_needed_intakes where id = v_a;

  perform pg_temp.act_as(v_nel);
  begin
    perform record_as_needed_dose(v_med, v_b);
    raise exception 'FAIL AN5: no question inside the window';
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_detail = pg_exception_detail;
    if sqlerrm like 'FAIL %' then raise; end if;
    if v_state <> 'MDR02' or v_detail <> iso_utc(v_at) then
      raise exception 'FAIL AN5: got % detail % (expected MDR02 %)', v_state, v_detail, iso_utc(v_at);
    end if;
  end;
  if pg_temp.intakes(v_med) <> 1 or pg_temp.units(v_med) <> 9 then
    raise exception 'FAIL AN5: the question wrote something';
  end if;
  raise notice 'PASS AN5 59 min later -> MDR02 with the last time, nothing written';

  perform record_as_needed_dose(v_med, v_b, true);
  if pg_temp.intakes(v_med) <> 2 or pg_temp.units(v_med) <> 8 then
    raise exception 'FAIL AN5: acknowledged record';
  end if;
  raise notice 'PASS AN5 acknowledged -> written';

  -- Withdrawn intakes never ask: withdraw the newest, age the other to the window's edge.
  perform withdraw_as_needed_dose(v_b);
  reset role;
  perform pg_temp.backdate(v_a, interval '1 minute');
  perform pg_temp.act_as(v_nel);
  perform record_as_needed_dose(v_med, gen_random_uuid());
  raise notice 'PASS AN5 at 60 min, and after a withdrawal -> no question';

  reset role;
  update system_timing set as_needed_recent_minutes = 0 where id;
  perform pg_temp.act_as(v_nel);
  perform record_as_needed_dose(v_med, gen_random_uuid());
  reset role;
  update system_timing set as_needed_recent_minutes = 60 where id;
  if pg_temp.intakes(v_med) <> 4 then raise exception 'FAIL AN5: count %', pg_temp.intakes(v_med); end if;
  raise notice 'PASS AN5 as_needed_recent_minutes = 0 turns the question off';
end $$;

-- ---------------------------------------------------------------------------
-- AN6. Undo
-- ---------------------------------------------------------------------------
do $$
declare
  v_nel uuid := 'cccccccc-0000-4000-8000-000000000001';
  v_med uuid; v_zero uuid; v_a uuid := gen_random_uuid(); v_b uuid := gen_random_uuid();
  v_c uuid := gen_random_uuid(); v_z uuid := gen_random_uuid(); r jsonb;
begin
  raise notice '--- AN6 undo ---';
  perform pg_temp.act_as(v_nel);
  v_med := pg_temp.med('AN6 Undo');
  v_zero := pg_temp.med('AN6 Zero');
  perform record_refill(v_med, 5);
  perform record_as_needed_dose(v_med, v_a);
  perform record_as_needed_dose(v_med, v_b, true);
  perform record_as_needed_dose(v_med, v_c, true);
  perform record_as_needed_dose(v_zero, v_z);
  perform pg_temp.act_as('cccccccc-0000-4000-8000-000000000002');
  perform pg_temp.expect_error(format('select withdraw_as_needed_dose(%L)', v_a), 'MDO01', 'AN6 another account');
  perform pg_temp.act_as(v_nel);
  perform pg_temp.expect_error(format('select withdraw_as_needed_dose(%L)', gen_random_uuid()), 'MDO01', 'AN6 no such intake');

  r := withdraw_as_needed_dose(v_a);
  if (r ->> 'id')::uuid <> v_a or (r ->> 'withdrawn_at')::timestamptz <> now() or pg_temp.units(v_med) <> 3
     or (select count(*) from inventory_transactions
          where as_needed_intake_id = v_a and delta = 1 and reason = 'dose_unconfirmed') <> 1
     or pg_temp.intakes(v_med) <> 3 then
    raise exception 'FAIL AN6: undo gave % with % left', r, pg_temp.units(v_med);
  end if;
  raise notice 'PASS AN6 inside two hours -> withdrawn, row kept, exactly one given back';
  perform pg_temp.expect_error(format('select withdraw_as_needed_dose(%L)', v_a), 'MDU01', 'AN6 a second undo');
  perform pg_temp.expect_error(format('select record_as_needed_dose(%L, %L)', v_med, v_a), 'MDO01',
    'AN6 the request id of a withdrawn intake is spent');
  if pg_temp.units(v_med) <> 3 then raise exception 'FAIL AN6: a refused undo moved the count'; end if;

  perform withdraw_as_needed_dose(v_z);
  if pg_temp.units(v_zero) <> 0 or exists (select 1 from inventory_transactions where as_needed_intake_id = v_z) then
    raise exception 'FAIL AN6: undo of a record that took nothing';
  end if;
  raise notice 'PASS AN6 a record that took nothing gives nothing back';

  reset role;
  perform pg_temp.backdate(v_b, interval '120 minutes');
  perform pg_temp.backdate(v_c, interval '119 minutes');
  perform pg_temp.act_as(v_nel);
  perform pg_temp.expect_error(format('select withdraw_as_needed_dose(%L)', v_b), 'MDU01', 'AN6 at two hours');
  perform stop_medicine(v_med);
  perform withdraw_as_needed_dose(v_c);
  if pg_temp.units(v_med) <> 4 then raise exception 'FAIL AN6: undo on a stopped medicine'; end if;
  raise notice 'PASS AN6 119 min later on a stopped medicine -> still allowed';
  raise notice '--- as-needed verification part 1 passed ---';
end $$;

delete from auth.users where id in (
  'cccccccc-0000-4000-8000-000000000001', 'cccccccc-0000-4000-8000-000000000002',
  'cccccccc-0000-4000-8000-000000000003');
