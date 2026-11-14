-- Medify — schema verification
--
-- Exercises the behaviour the migrations claim to provide, rather than merely
-- checking that they applied. Run against the local stack:
--
--   npm run db:verify
--
-- Every check raises an exception on failure, so a clean run means every
-- assertion held. Cross-account reads and direct writes are attempted against
-- the row-level policies and their failure is recorded (security testing).
--
-- Iteration 3: clients read through RLS and write only through RPCs (D2), so
-- fixtures that a client may no longer write are inserted as postgres. State
-- checks use rows placed relative to now(), or generate_dose_events(…, p_now),
-- so the result does not depend on the hour the script runs.

\set ON_ERROR_STOP on
set client_min_messages to notice;

-- Re-runnable: everything hangs off these users and goes with them by cascade.
-- Seed users (supabase/seed.sql) use different ids and are left alone.
delete from auth.users where id in (
  '11111111-1111-1111-1111-111111111111',
  '22222222-2222-2222-2222-222222222222',
  '33333333-3333-3333-3333-333333333333'
);

-- Scheduling is decided in the user's calendar day (profiles.timezone).
set timezone to 'Asia/Manila';

-- ---------------------------------------------------------------------------
-- Test helpers (session-local)
-- ---------------------------------------------------------------------------

create function pg_temp.mk_user(p_id uuid, p_phone text, p_name text, p_tz text default 'Asia/Manila')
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
    jsonb_build_object('display_name', p_name, 'timezone', p_tz), false,
    '', '', '', '', '', '', '', '');
  insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (p_id::text, p_id,
          jsonb_build_object('sub', p_id::text, 'phone', p_phone, 'phone_verified', true),
          'phone', now(), now(), now());
end $$;

create function pg_temp.act_as(p_id uuid, p_email text default null)
returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_id, 'role', 'authenticated', 'email', p_email)::text, true);
  perform set_config('role', 'authenticated', true);
end $$;

-- Runs p_sql and requires it to fail with p_state.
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

-- Runs a write and requires it to be refused (42501) or to change 0 rows.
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

create function pg_temp.at_local(p_day int, p_hhmm text)
returns timestamptz language sql as $$
  select (current_date + p_day + p_hhmm::time)::timestamptz;
$$;

-- A medicine with no schedule entries, so tests place every dose themselves.
create function pg_temp.mk_med(p_owner uuid, p_name text, p_priority priority_level default 'high')
returns uuid language sql as $$
  insert into medications (owner_id, name, dosage, form, regimen_type, priority, meal_requirement,
                           starts_on, regimen_effective_from)
  values (p_owner, p_name, '1 mg', 'tablet', 'daily', p_priority, 'none',
          current_date - 30, now() - interval '30 days')
  returning id;
$$;

create function pg_temp.mk_dose(p_med uuid, p_at timestamptz, p_status dose_status default 'pending',
                                p_confirmed_at timestamptz default null, p_late boolean default false)
returns uuid language sql as $$
  insert into dose_events (medication_id, owner_id, scheduled_for, schedule_kind, status,
                           confirmed_at, skipped_at, confirmed_late)
  values (p_med, '00000000-0000-0000-0000-000000000000', p_at, 'clock', p_status,
          case when p_status = 'confirmed' then coalesce(p_confirmed_at, now()) end,
          case when p_status = 'skipped' then now() end, p_late)
  returning id;
$$;

create function pg_temp.daily(p_name text, p_priority text, p_times text[], p_id uuid default null)
returns jsonb language sql as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'id', p_id, 'name', p_name, 'dosage', '500 mg', 'form', 'tablet',
    'meal_requirement', 'none', 'priority', p_priority,
    'regimen', jsonb_build_object('type', 'daily', 'slots',
      (select jsonb_agg(jsonb_build_object('timing', jsonb_build_object('kind', 'fixed', 'time', t)))
         from unnest(p_times) t))));
$$;

create function pg_temp.card(p_dose uuid) returns text language sql as $$
  select card_state from v_day_doses where id = p_dose;
$$;

-- ---------------------------------------------------------------------------
-- 1. Accounts (FR-01, FR-04, D3)
-- ---------------------------------------------------------------------------
do $$
declare
  v_rosa uuid := '11111111-1111-1111-1111-111111111111';
  v_tita uuid := '33333333-3333-3333-3333-333333333333';
  r record;
begin
  raise notice '--- accounts ---';
  perform pg_temp.mk_user(v_rosa, '639170000091', 'Rosa');
  perform pg_temp.mk_user('22222222-2222-2222-2222-222222222222', '639170000092', 'Miguel');
  perform pg_temp.mk_user(v_tita, '639170000093', '  Tita  ', 'Asia/Tokyo');

  select p.display_name, p.contact_number, p.timezone, s.state into r
    from profiles p join account_status s on s.account_id = p.id where p.id = v_tita;
  if r.display_name <> 'Tita' or r.contact_number <> '639170000093'
     or r.timezone <> 'Asia/Tokyo' or r.state <> 'active' then
    raise exception 'FAIL D3: handle_new_user gave %', r;
  end if;
  raise notice 'PASS D3: phone user gets contact_number = phone, active status, metadata timezone';

  update auth.users set phone = '639170000094' where id = v_tita;
  if (select contact_number from profiles where id = v_tita) <> '639170000094' then
    raise exception 'FAIL D3: contact_number not synced from auth.users.phone';
  end if;
  raise notice 'PASS D3: contact_number follows the verified phone';

  if (select count(*) from profiles where id in (v_rosa, '22222222-2222-2222-2222-222222222222')) <> 2 then
    raise exception 'FAIL FR-01: profiles not provisioned';
  end if;
  raise notice 'PASS FR-01/FR-04: one profile per account, no role column';
end $$;

-- ---------------------------------------------------------------------------
-- 2. Owner-side behaviour (FR-07 .. FR-39). Updated for save_medicine (D5).
-- ---------------------------------------------------------------------------
do $$
declare
  v_rosa  uuid := '11111111-1111-1111-1111-111111111111';
  v_med   uuid;
  v_other uuid;
  v_a     uuid;
  v_b     uuid;
  v_count int;
  v_iv    interval;
  v_text  text;
begin
  raise notice '--- owner-side checks ---';
  perform pg_temp.act_as(v_rosa);

  v_med := (save_medicine(pg_temp.daily('Metformin', 'high', array['08:00', '20:00'])) ->> 'medication_id')::uuid;
  select count(*) into v_count from dose_events where medication_id = v_med;
  if v_count < 28 then
    raise exception 'FAIL FR-09: daily expansion produced only % doses', v_count;
  end if;
  if not exists (select 1 from inventory where medication_id = v_med)
     or (select count(*) from medication_regimen_versions where medication_id = v_med) <> 1 then
    raise exception 'FAIL: inventory row or first version row missing';
  end if;
  raise notice 'PASS FR-07/FR-09: daily regimen expanded to % doses, one version row', v_count;

  v_other := (save_medicine('{"name":"Amoxicillin","dosage":"500 mg","meal_requirement":"after_meal",
    "priority":"high","regimen":{"type":"interval","intervalHours":8,"firstDoseTime":"06:00"}}') ->> 'medication_id')::uuid;
  select min(gap) into v_iv from (
    select scheduled_for - lag(scheduled_for) over (order by scheduled_for) as gap
    from dose_events where medication_id = v_other) g where gap is not null;
  if v_iv <> interval '8 hours' or (select count(*) from dose_events where medication_id = v_other) < 30 then
    raise exception 'FAIL FR-11: interval spacing %', v_iv;
  end if;
  raise notice 'PASS FR-11: interval regimen at exactly 8h spacing';

  v_other := (save_medicine('{"name":"Vitamin D","dosage":"1000 IU","meal_requirement":"none","priority":"low",
    "regimen":{"type":"daily","slots":[{"timing":{"kind":"window","window":"morning"}}]}}') ->> 'medication_id')::uuid;
  select window_ends_at - scheduled_for into v_iv from dose_events where medication_id = v_other limit 1;
  if v_iv <> interval '5 hours' then
    raise exception 'FAIL FR-10: morning window spans %', v_iv;
  end if;
  raise notice 'PASS FR-10: windowed doses carry a 5-hour morning window';

  v_other := (save_medicine(jsonb_build_object('name', 'Prednisone', 'dosage', '20 mg',
    'meal_requirement', 'none', 'priority', 'medium', 'regimen', jsonb_build_object(
      'type', 'tapering', 'slots', '[{"timing":{"kind":"fixed","time":"09:00"}}]'::jsonb,
      'steps', jsonb_build_array(
        jsonb_build_object('dosage', '20 mg', 'startDate', to_char(current_date, 'YYYY-MM-DD'),
                           'endDate', to_char(current_date + 2, 'YYYY-MM-DD')),
        jsonb_build_object('dosage', '10 mg', 'startDate', to_char(current_date + 3, 'YYYY-MM-DD'),
                           'endDate', to_char(current_date + 5, 'YYYY-MM-DD')))))) ->> 'medication_id')::uuid;
  select count(*) into v_count from dose_events where medication_id = v_other;
  select dosage into v_text from dose_events
   where medication_id = v_other and scheduled_for = pg_temp.at_local(3, '09:00');
  if v_count <> 5 + (pg_temp.at_local(0, '09:00') >= now())::int or v_text <> '10 mg' then
    raise exception 'FAIL FR-09: taper gave % doses, step-2 dosage %', v_count, v_text;
  end if;
  raise notice 'PASS FR-09: taper follows its steps and carries the step dosage';

  v_other := (save_medicine('{"name":"Paracetamol","dosage":"500 mg","meal_requirement":"none",
    "priority":"medium","regimen":{"type":"asNeeded"}}') ->> 'medication_id')::uuid;
  if exists (select 1 from dose_events where medication_id = v_other) then
    raise exception 'FAIL FR-14: as-needed medication generated scheduled doses';
  end if;

  -- FR-17 / FR-36 (updated: the first generated dose may not be open yet).
  reset role;
  update inventory set remaining_units = 30 where medication_id = v_med;
  v_a := pg_temp.mk_dose(v_med, now() + interval '10 minutes');
  perform pg_temp.act_as(v_rosa);
  perform confirm_dose(v_a);
  if (select status from dose_events where id = v_a) <> 'confirmed'
     or (select remaining_units from inventory where medication_id = v_med) <> 29 then
    raise exception 'FAIL FR-17/FR-36: confirm did not record or decrement';
  end if;
  raise notice 'PASS FR-17/FR-36: dose confirmed, inventory 30 -> 29';

  -- FR-20: 12-hour gap -> 2-hour cap.
  reset role;
  v_other := pg_temp.mk_med(v_rosa, 'GuardCap');
  v_a := pg_temp.mk_dose(v_other, now() + interval '10 minutes');
  perform pg_temp.mk_dose(v_other, now() + interval '12 hours 10 minutes');
  perform pg_temp.act_as(v_rosa);
  perform confirm_dose(v_a);
  if guard_interval_for(v_a) <> interval '2 hours' or guard_until(v_a) <= now() then
    raise exception 'FAIL FR-20: guard interval is %', guard_interval_for(v_a);
  end if;
  raise notice 'PASS FR-20: guard capped at 2 hours for a 12-hour gap';

  -- FR-19 / FR-20a: half the gap, and the next dose is refused inside it.
  reset role;
  v_other := pg_temp.mk_med(v_rosa, 'GuardHalf', 'medium');
  v_a := pg_temp.mk_dose(v_other, now() - interval '10 minutes');
  v_b := pg_temp.mk_dose(v_other, now() + interval '20 minutes');
  perform pg_temp.act_as(v_rosa);
  perform confirm_dose(v_a);
  perform pg_temp.expect_error(format('select confirm_dose(%L)', v_b), 'MDG01', 'FR-19: same medicine inside the guard');
  if pg_temp.card(v_b) <> 'guardBlocked' or pg_temp.card(v_a) <> 'loggedRecently'
     or (select blocking_guard_until from v_day_doses where id = v_b) is null then
    raise exception 'FAIL FR-19: v_day_doses gave % / %', pg_temp.card(v_a), pg_temp.card(v_b);
  end if;
  raise notice 'PASS FR-19: v_day_doses reports guardBlocked and loggedRecently';

  -- FR-21 (updated in iteration 9, D1 and D8): as-needed intakes are not dose events, so no
  -- guard applies to them. A dose_events row is always a scheduled dose and is always guarded,
  -- even when its medicine is now flagged as-needed (a switch that starts tomorrow).
  v_other := (select id from medications where owner_id = v_rosa and name = 'Paracetamol');
  perform record_as_needed_dose(v_other, gen_random_uuid());
  perform record_as_needed_dose(v_other, gen_random_uuid(), true);
  if (select count(*) from as_needed_intakes where medication_id = v_other) <> 2
     or exists (select 1 from dose_events where medication_id = v_other) then
    raise exception 'FAIL FR-21: two as-needed intakes in a row were not both recorded';
  end if;
  reset role;
  v_a := pg_temp.mk_dose(v_other, now(), 'confirmed');
  v_b := pg_temp.mk_dose(v_other, now() + interval '1 minute');
  perform pg_temp.act_as(v_rosa);
  if guard_interval_for(v_a) is null then
    raise exception 'FAIL FR-20c: a scheduled dose of a medicine now flagged as-needed has no guard';
  end if;
  perform pg_temp.expect_error(format('select confirm_dose(%L)', v_b), 'MDG01', 'FR-20c: guarded after a switch to as-needed');
  raise notice 'PASS FR-14/FR-21: as-needed intakes are never guarded; scheduled doses always are';

  -- FR-18: a deliberate skip of a due dose (updated: only while due).
  reset role;
  v_other := pg_temp.mk_med(v_rosa, 'SkipMe');
  v_a := pg_temp.mk_dose(v_other, now() + interval '10 minutes');
  perform pg_temp.act_as(v_rosa);
  perform skip_dose(v_a);
  if (select status from dose_events where id = v_a) <> 'skipped' or pg_temp.card(v_a) <> 'skipped' then
    raise exception 'FAIL FR-18: skip not recorded';
  end if;
  raise notice 'PASS FR-18: deliberate skip recorded as its own status';

  if grace_period('high') <> interval '15 minutes' or grace_period('medium') <> interval '30 minutes'
     or grace_period('low') <> interval '60 minutes' then
    raise exception 'FAIL FR-31: grace periods do not match 15/30/60';
  end if;
  raise notice 'PASS FR-31: grace periods are 15 / 30 / 60 minutes';

  select confirmed_count into v_count from v_adherence_summary
   where medication_id = v_med and period_type = 'week' order by period_start limit 1;
  if coalesce(v_count, 0) < 1 then
    raise exception 'FAIL FR-39: adherence summary shows no confirmed doses';
  end if;
  raise notice 'PASS FR-39: adherence summary derives counts from the log';
end $$;

-- ---------------------------------------------------------------------------
-- 3. Miguel's own data, used by the cross-account checks
-- ---------------------------------------------------------------------------
do $$
declare
  v_miguel uuid := '22222222-2222-2222-2222-222222222222';
  v_med    uuid;
  v_dose   uuid;
begin
  perform pg_temp.act_as(v_miguel);
  v_med := (save_medicine(pg_temp.daily('Losartan', 'medium', array['09:00'])) ->> 'medication_id')::uuid;
  reset role;
  v_dose := pg_temp.mk_dose(v_med, now() + interval '5 minutes');
  perform pg_temp.act_as(v_miguel);
  perform confirm_dose(v_dose);
  perform withdraw_dose(v_dose);
  reset role;
  -- Iteration 4: invitations name a verified mobile number, one outstanding per primary user.
  -- Rosa -> Miguel's number, and Tita -> a number that is not Miguel's.
  insert into pairings (primary_user_id, invited_phone) values
    ('11111111-1111-1111-1111-111111111111', '+639170000092'),
    ('33333333-3333-3333-3333-333333333333', '+639170000099');
  insert into notification_dispatches (kind, account_id, reference_time)
  values ('due_dose', '11111111-1111-1111-1111-111111111111', now());
end $$;

-- ---------------------------------------------------------------------------
-- 4. Security testing (NFR-17, FR-25, D2): every direct write must fail
-- ---------------------------------------------------------------------------
do $$
declare
  v_rosa     uuid := '11111111-1111-1111-1111-111111111111';
  v_miguel   uuid := '22222222-2222-2222-2222-222222222222';
  v_med      uuid;
  v_m_med    uuid;
  v_dose     uuid;
  v_m_dose   uuid;
  v_pair     uuid;
  v_dispatch uuid;
  v_count    int;
  v_before   int;
begin
  raise notice '--- security testing ---';
  select id into v_med from medications where owner_id = v_rosa and name = 'Metformin';
  select id into v_m_med from medications where owner_id = v_miguel and name = 'Losartan';
  select id into v_dose from dose_events where medication_id = v_med and status = 'pending' limit 1;
  select id into v_m_dose from dose_events where medication_id = v_m_med limit 1;
  select id into v_pair from pairings where primary_user_id = v_rosa order by id limit 1;
  select id into v_dispatch from notification_dispatches where account_id = v_rosa limit 1;
  select count(*) into v_before from dose_events where owner_id = v_rosa;

  -- Miguel, with no relationship to Rosa, reads nothing of hers.
  perform pg_temp.act_as(v_miguel);
  if (select count(*) from medications where owner_id = v_rosa) <> 0
     or (select count(*) from dose_events where owner_id = v_rosa) <> 0
     or (select count(*) from v_day_doses where owner_id = v_rosa) <> 0
     or (select count(*) from v_adherence_summary where owner_id = v_rosa) <> 0
     or (select count(*) from v_inventory_status where owner_id = v_rosa) <> 0 then
    raise exception 'FAIL NFR-17: Miguel read Rosa''s data';
  end if;
  raise notice 'PASS NFR-17/FR-25: cross-account reads return 0 rows, views included';

  -- Pairings: the invitee may not rewrite the invitation.
  perform pg_temp.expect_no_write(format(
    'update pairings set primary_user_id = %L where id = %L', v_miguel, v_pair), 'invitee rewrites primary_user_id');
  perform pg_temp.expect_no_write(format(
    'update pairings set invited_phone = %L where id = %L', '+639170000098', v_pair), 'invitee rewrites invited_phone');
  perform pg_temp.expect_no_write(format(
    'update pairings set status = %L, companion_id = %L where id = %L', 'active', v_miguel, v_pair), 'invitee sets status');
  perform pg_temp.expect_no_write(format('delete from pairings where id = %L', v_pair), 'invitee deletes a pairing');

  perform pg_temp.act_as(v_rosa);
  perform pg_temp.expect_no_write(format(
    'update pairings set companion_id = %L where id = %L', v_miguel, v_pair), 'primary sets companion_id');
  perform pg_temp.expect_no_write(format('delete from pairings where id = %L', v_pair), 'primary deletes a pairing');
  perform pg_temp.expect_error(format(
    'insert into pairings (primary_user_id, invited_phone, status) values (%L, %L, %L)', v_rosa, '+639170000097', 'active'),
    '42501', 'primary inserts an active pairing');
  perform pg_temp.expect_error(format(
    'insert into pairings (primary_user_id, invited_phone, companion_id) values (%L, %L, %L)', v_rosa, '+639170000097', v_miguel),
    '42501', 'primary inserts a pairing naming a companion');
  perform pg_temp.expect_error(format(
    'insert into pairings (primary_user_id, invited_phone) values (%L, %L)', v_rosa, '+639170000097'),
    '42501', 'primary inserts a plain invitation (RPC only)');

  -- dose_events: no client write of any kind.
  perform pg_temp.expect_no_write(format(
    'update dose_events set medication_id = %L where id = %L', v_m_med, v_dose), 'Rosa moves a dose to Miguel''s medicine');
  perform pg_temp.expect_no_write(format(
    'update dose_events set status = %L, confirmed_at = now() where id = %L', 'confirmed', v_dose), 'Rosa sets a dose status');
  perform pg_temp.expect_error(format(
    'insert into dose_events (medication_id, owner_id, scheduled_for, schedule_kind, status, confirmed_at)
     values (%L, %L, now(), %L, %L, now())', v_med, v_rosa, 'clock', 'confirmed'), '42501', 'Rosa inserts a confirmed dose');
  perform pg_temp.expect_no_write(format('delete from dose_events where id = %L', v_dose), 'Rosa deletes a dose');

  -- medications and their detail: read only.
  perform pg_temp.expect_no_write(format('update medications set name = %L where id = %L', 'X', v_med), 'Rosa updates a medication');
  perform pg_temp.expect_error(format(
    'insert into medications (owner_id, name, dosage, regimen_type) values (%L, %L, %L, %L)', v_rosa, 'X', '1 mg', 'daily'),
    '42501', 'Rosa inserts a medication');
  perform pg_temp.expect_error(format(
    'insert into medications (owner_id, name, dosage, regimen_type) values (%L, %L, %L, %L)', v_miguel, 'X', '1 mg', 'daily'),
    '42501', 'Rosa inserts a medication owned by Miguel');
  perform pg_temp.expect_no_write(format('delete from medications where id = %L', v_med), 'Rosa deletes a medication');
  perform pg_temp.expect_no_write(format(
    'update schedule_entries set clock_time = %L where medication_id = %L', '03:00', v_med), 'Rosa updates schedule_entries');
  perform pg_temp.expect_no_write(format('delete from schedule_entries where medication_id = %L', v_med), 'Rosa deletes schedule_entries');
  perform pg_temp.expect_error(format(
    'insert into schedule_entries (medication_id, kind, clock_time) values (%L, %L, %L)', v_med, 'clock', '03:00'),
    '42501', 'Rosa inserts schedule_entries');
  perform pg_temp.expect_error(format(
    'insert into regimen_steps (medication_id, step_index, dosage, starts_on, ends_on) values (%L, 9, %L, current_date, current_date)',
    v_med, '1 mg'), '42501', 'Rosa inserts regimen_steps');
  perform pg_temp.expect_no_write(format(
    'update inventory set remaining_units = 999 where medication_id = %L', v_med), 'Rosa updates inventory');
  perform pg_temp.expect_no_write(format('delete from inventory where medication_id = %L', v_med), 'Rosa deletes inventory');
  perform pg_temp.expect_error(format(
    'insert into inventory_transactions (medication_id, delta, reason) values (%L, 50, %L)', v_med, 'refill'),
    '42501', 'Rosa fabricates an inventory transaction');
  perform pg_temp.expect_no_write(format(
    'update notification_dispatches set received_at = now() where id = %L', v_dispatch), 'Rosa updates a dispatch');

  -- profiles: no direct writes since iteration 7 (C47); the name changes only through
  -- update_my_profile (account_verification_1.sql A1 covers it in full).
  perform pg_temp.expect_no_write(format('update profiles set contact_number = %L where id = %L', '639999999999', v_rosa),
    'Rosa changes her contact_number');
  perform pg_temp.expect_no_write(format('update profiles set timezone = %L where id = %L', 'Mars/Base', v_rosa),
    'Rosa sets her timezone directly');
  perform pg_temp.expect_no_write(format('update profiles set display_name = %L where id = %L', 'Rosa', v_rosa),
    'Rosa edits her name directly');
  perform pg_temp.expect_no_write(format('delete from profiles where id = %L', v_rosa), 'Rosa deletes her profile');
  if update_my_profile('Rosa', null) ->> 'display_name' <> 'Rosa' then
    raise exception 'FAIL D2: Rosa could not edit her own name';
  end if;

  -- Revoked functions.
  perform pg_temp.expect_error('select delete_my_account()', '42501', 'delete_my_account revoked (C9)');
  perform pg_temp.expect_error('select save_medication(''{}''::jsonb)', '42501', 'save_medication revoked (C4)');
  perform pg_temp.expect_error(format('select regenerate_dose_events(%L)', v_med), '42501', 'regenerate_dose_events revoked');
  perform pg_temp.expect_error(format('select generate_dose_events(%L, true)', v_med), '42501', 'generate_dose_events not granted');
  perform pg_temp.expect_error('select top_up_all_dose_events()', '42501', 'top_up_all_dose_events service only');

  -- Rosa reads none of Miguel's new-table rows.
  if (select count(*) from v_day_doses where owner_id = v_miguel) <> 0
     or (select count(*) from medication_regimen_versions where owner_id = v_miguel) <> 0
     or (select count(*) from account_status where account_id = v_miguel) <> 0
     or (select count(*) from dose_status_history where owner_id = v_miguel) <> 0 then
    raise exception 'FAIL D2: Rosa read Miguel''s rows from a new table';
  end if;
  raise notice 'PASS D2: new tables are select-own only';

  -- RPCs refuse another account's ids.
  perform pg_temp.expect_error(format('select confirm_dose(%L)', v_m_dose), 'MDO01', 'confirm Miguel''s dose');
  perform pg_temp.expect_error(format('select skip_dose(%L)', v_m_dose), 'MDO01', 'skip Miguel''s dose');
  perform pg_temp.expect_error(format('select withdraw_dose(%L)', v_m_dose), 'MDO01', 'withdraw Miguel''s dose');
  perform pg_temp.expect_error(format('select stop_medicine(%L)', v_m_med), 'MDO01', 'stop Miguel''s medicine');
  perform pg_temp.expect_error(format('select start_medicine(%L)', v_m_med), 'MDO01', 'start Miguel''s medicine');
  perform pg_temp.expect_error(format('select preview_medicine_change(%L, %L)', v_m_med,
    pg_temp.daily('X', 'low', array['01:00'])), 'MDO01', 'preview Miguel''s medicine');
  perform pg_temp.expect_error(format('select save_medicine(%L)',
    pg_temp.daily('X', 'low', array['01:00'], v_m_med)), 'MDO01', 'save over Miguel''s medicine');

  reset role;
  if (select count(*) from dose_events where owner_id = v_rosa) <> v_before then
    raise exception 'FAIL FR-08: Rosa''s dose history changed during the attacks';
  end if;
  raise notice 'PASS FR-08: dose history intact after every attack';

  -- Pin triggers hold for every role, postgres included.
  perform pg_temp.expect_error(format(
    'update dose_events set scheduled_for = scheduled_for + interval ''1 minute'' where id = %L', v_dose),
    '42501', 'postgres moves a dose (pin trigger)');
  perform pg_temp.expect_error(format('update pairings set primary_user_id = %L where id = %L', v_miguel, v_pair),
    '42501', 'postgres rewrites a pairing (pin trigger)');
end $$;

-- ---------------------------------------------------------------------------
-- 5. Pairings: the allowed paths (D2)
-- ---------------------------------------------------------------------------
do $$
declare
  v_rosa   uuid := '11111111-1111-1111-1111-111111111111';
  v_miguel uuid := '22222222-2222-2222-2222-222222222222';
  v_pair   uuid;
  v_other  uuid;
  r        pairings;
begin
  raise notice '--- pairings ---';
  select id into v_pair from pairings where primary_user_id = v_rosa and status = 'invited';
  select id into v_other from pairings
   where primary_user_id = '33333333-3333-3333-3333-333333333333' and status = 'invited';

  -- Tita's verified number is not the one Rosa invited; Miguel's is not the one Tita invited.
  perform pg_temp.act_as('33333333-3333-3333-3333-333333333333');
  perform pg_temp.expect_error(format('select accept_pairing(%L)', v_pair), 'MDP01', 'accept by another account');
  perform pg_temp.act_as(v_miguel);
  perform pg_temp.expect_error(format('select accept_pairing(%L)', v_other), 'MDP01', 'accept a request to another number');

  -- Accepted on Miguel's verified phone alone: the JWT carries no email claim.
  r := accept_pairing(v_pair);
  if r.status <> 'active' or r.companion_id <> v_miguel or r.responded_at is null
     or r.active_since is null or r.primary_user_id <> v_rosa or r.invited_phone <> '+639170000092' then
    raise exception 'FAIL FR-23: accept_pairing gave %', r;
  end if;
  raise notice 'PASS FR-23: accept_pairing by verified phone changes only companion_id, status, responded_at, active_since';

  perform pg_temp.act_as(v_rosa);
  r := set_pairing_status(v_pair, 'paused');
  if r.status <> 'paused' or r.paused_at is null then
    raise exception 'FAIL FR-24: pause gave %', r;
  end if;
  perform pg_temp.expect_error(format('select set_pairing_status(%L, %L)', v_pair, 'invited'),
    'MDP01', 'paused -> invited refused');
  raise notice 'PASS FR-24: active -> paused allowed';
end $$;

-- ---------------------------------------------------------------------------
-- 6. Generation cutoff and edits (D5, D6)
-- ---------------------------------------------------------------------------
do $$
declare
  v_rosa uuid := '11111111-1111-1111-1111-111111111111';
  v_med  uuid;
  v_conf uuid;
  v_n0   int;
  v_res  jsonb;
  v_g0   timestamptz;
  v_t1   text := to_char(now() + interval '3 hours', 'HH24:MI');
  v_t2   text := to_char(now() + interval '4 hours', 'HH24:MI');
begin
  raise notice '--- generation and edits ---';

  -- Activation cutoff, with p_now fixed at 12:00 today.
  perform pg_temp.act_as(v_rosa);
  v_med := (save_medicine('{"name":"Cutoff","dosage":"5 mg","meal_requirement":"none","priority":"high",
    "regimen":{"type":"daily","slots":[{"timing":{"kind":"fixed","time":"11:40"}},
      {"timing":{"kind":"fixed","time":"12:30"}},{"timing":{"kind":"window","window":"afternoon"}}]}}') ->> 'medication_id')::uuid;
  reset role;
  delete from dose_events where medication_id = v_med;
  update medications set regimen_effective_from = now() - interval '1 day' where id = v_med;
  perform generate_dose_events(v_med, true, pg_temp.at_local(0, '12:00'));
  if exists (select 1 from dose_events where medication_id = v_med and scheduled_for = pg_temp.at_local(0, '11:40'))
     or not exists (select 1 from dose_events where medication_id = v_med and scheduled_for = pg_temp.at_local(0, '12:30'))
     or not exists (select 1 from dose_events where medication_id = v_med and window_name = 'afternoon'
                      and scheduled_for = pg_temp.at_local(0, '11:00')) then
    raise exception 'FAIL D6: activation cutoff not applied';
  end if;
  raise notice 'PASS D6: p_now-20min has no dose, p_now+30min and an open window do (it-2 D3a)';

  -- Edit after a confirmed dose: tomorrow, never a second dose today.
  perform pg_temp.act_as(v_rosa);
  v_med := (save_medicine(pg_temp.daily('EditLater', 'high', array['08:00', '21:00'])) ->> 'medication_id')::uuid;
  reset role;
  v_conf := pg_temp.mk_dose(v_med, now(), 'confirmed');
  select count(*) into v_n0 from dose_events
   where medication_id = v_med and scheduled_for >= pg_temp.at_local(0, '00:00') and scheduled_for < pg_temp.at_local(1, '00:00');
  perform pg_temp.act_as(v_rosa);
  if not (preview_medicine_change(v_med, pg_temp.daily('EditLater', 'high', array['08:00', '22:00'])) ->> 'changes_start_tomorrow')::boolean then
    raise exception 'FAIL D5: preview did not report changes start tomorrow';
  end if;
  v_res := save_medicine(pg_temp.daily('EditLater', 'high', array['08:00', '22:00'], v_med));
  if not (v_res ->> 'changes_start_tomorrow')::boolean
     or (select status from dose_events where id = v_conf) <> 'confirmed'
     or (select count(*) from dose_events where medication_id = v_med
           and scheduled_for >= pg_temp.at_local(0, '00:00') and scheduled_for < pg_temp.at_local(1, '00:00')) <> v_n0
     or (select array_agg(to_char(scheduled_for, 'HH24:MI') order by scheduled_for) from dose_events
           where medication_id = v_med and scheduled_for >= pg_temp.at_local(1, '00:00')
             and scheduled_for < pg_temp.at_local(2, '00:00')) <> array['08:00', '22:00']
     or (select count(*) from medication_regimen_versions where medication_id = v_med) <> 2 then
    raise exception 'FAIL D5: edit after a confirmed dose gave %', v_res;
  end if;
  raise notice 'PASS D5: edit after a confirmed dose starts tomorrow, today unchanged, 2 versions (it-2 D4)';

  v_res := save_medicine(pg_temp.daily('EditLater', 'high', array['08:00', '23:00'], v_med));
  if (select count(*) from medication_regimen_versions where medication_id = v_med) <> 2
     or (select array_agg(to_char(scheduled_for, 'HH24:MI') order by scheduled_for) from dose_events
           where medication_id = v_med and scheduled_for >= pg_temp.at_local(1, '00:00')
             and scheduled_for < pg_temp.at_local(2, '00:00')) <> array['08:00', '23:00'] then
    raise exception 'FAIL D5: a second same-day edit did not replace the pending version';
  end if;
  raise notice 'PASS D5: a second same-day edit replaces the pending version row';

  v_g0 := (select grace_deadline(d) from dose_events d where d.id = v_conf);
  v_res := save_medicine(pg_temp.daily('EditLater', 'low', array['08:00', '23:00'], v_med));
  if (select grace_deadline(d) from dose_events d where d.id = v_conf) <> v_g0
     or exists (select 1 from dose_events where medication_id = v_med
                  and scheduled_for >= pg_temp.at_local(1, '00:00') and priority <> 'low') then
    raise exception 'FAIL C5: a priority edit changed today''s grace deadline';
  end if;
  raise notice 'PASS C5: a priority edit after the start leaves today''s grace unchanged';

  -- Edit before anything opened: replaced from now.
  v_med := (save_medicine(pg_temp.daily('EditNow', 'medium', array[v_t1])) ->> 'medication_id')::uuid;
  if (preview_medicine_change(v_med, pg_temp.daily('EditNow', 'medium', array[v_t2])) ->> 'changes_start_tomorrow')::boolean then
    raise exception 'FAIL D5: preview said tomorrow before anything opened';
  end if;
  v_res := save_medicine(pg_temp.daily('EditNow', 'medium', array[v_t2], v_med));
  if (v_res ->> 'changes_start_tomorrow')::boolean
     or exists (select 1 from dose_events where medication_id = v_med and to_char(scheduled_for, 'HH24:MI') = v_t1)
     or not exists (select 1 from dose_events where medication_id = v_med and to_char(scheduled_for, 'HH24:MI') = v_t2) then
    raise exception 'FAIL D5: edit before anything opened gave %', v_res;
  end if;
  raise notice 'PASS D5: edit before anything opened applies from now';

  perform pg_temp.expect_error('select save_medicine(''{"name":"","dosage":"5 mg","meal_requirement":"none","priority":"low","regimen":{"type":"asNeeded"}}'')',
    'MDV01', 'save_medicine rejects an empty name');
  perform pg_temp.expect_error('select save_medicine(''{"name":"X","dosage":"5 mg","meal_requirement":"none","priority":"low","regimen":{"type":"interval","intervalHours":5,"firstDoseTime":"06:00"}}'')',
    'MDV01', 'save_medicine rejects a 5-hour interval');
end $$;

-- ---------------------------------------------------------------------------
-- 7. Dose RPCs (D8)
-- ---------------------------------------------------------------------------
do $$
declare
  v_rosa uuid := '11111111-1111-1111-1111-111111111111';
  v_med  uuid;
  v_d    uuid;
  r      dose_events;
begin
  raise notice '--- dose RPCs ---';
  reset role;
  v_d := pg_temp.mk_dose(pg_temp.mk_med(v_rosa, 'NotOpen'), now() + interval '2 hours');
  perform pg_temp.act_as(v_rosa);
  perform pg_temp.expect_error(format('select confirm_dose(%L)', v_d), 'MDN01', 'confirm before opens');
  perform pg_temp.expect_error(format('select skip_dose(%L)', v_d), 'MDN01', 'skip before opens');

  reset role;
  v_med := pg_temp.mk_med(v_rosa, 'Double');
  v_d := pg_temp.mk_dose(v_med, now() + interval '5 minutes');
  update inventory set remaining_units = 10 where medication_id = v_med;
  perform pg_temp.act_as(v_rosa);
  r := confirm_dose(v_d);
  if r.confirmed_late or (select remaining_units from inventory where medication_id = v_med) <> 9 then
    raise exception 'FAIL D8: on-time confirm gave %', r;
  end if;
  perform pg_temp.expect_error(format('select confirm_dose(%L)', v_d), 'MDS02', 'double confirm');
  r := withdraw_dose(v_d);
  if r.status <> 'pending' or r.withdrawn_at is null or r.confirmed_at is not null
     or (select remaining_units from inventory where medication_id = v_med) <> 10
     or not exists (select 1 from inventory_transactions where dose_event_id = v_d and reason = 'dose_unconfirmed')
     or not exists (select 1 from dose_status_history where dose_event_id = v_d and is_withdrawal)
     or pg_temp.card(v_d) <> 'due' then
    raise exception 'FAIL FR-21a: withdraw gave %', r;
  end if;
  raise notice 'PASS FR-21a: Undo inside the guard -> pending, withdrawn_at, history, inventory +1, due';
  reset role;
  if exists (select 1 from v_scheduler_doses where id = v_d) then
    raise exception 'FAIL FR-21a: a withdrawn dose is still in v_scheduler_doses';
  end if;
  raise notice 'PASS FR-21a: v_scheduler_doses excludes withdrawn doses';

  v_d := pg_temp.mk_dose(pg_temp.mk_med(v_rosa, 'LateNoFlag'), now() - interval '1 hour');
  perform pg_temp.act_as(v_rosa);
  perform pg_temp.expect_error(format('select confirm_dose(%L)', v_d), 'MDL02', 'late without the flag');
  reset role;
  v_d := pg_temp.mk_dose(pg_temp.mk_med(v_rosa, 'LateClosed'), now() - interval '30 hours');
  perform pg_temp.act_as(v_rosa);
  perform pg_temp.expect_error(format('select confirm_dose(%L, true)', v_d), 'MDL01', 'late after the deadline');

  reset role;
  if now() - interval '16 minutes' >= pg_temp.at_local(0, '00:00') then
    v_d := pg_temp.mk_dose(pg_temp.mk_med(v_rosa, 'LateOk'), now() - interval '16 minutes');
    perform pg_temp.act_as(v_rosa);
    r := confirm_dose(v_d, true);
    if not r.confirmed_late or pg_temp.card(v_d) <> 'confirmedLate' then
      raise exception 'FAIL FR-30b: late confirm gave %', r;
    end if;
    raise notice 'PASS FR-30b: late with the flag -> confirmed_late';
    reset role;
  else
    raise notice 'SKIP FR-30b late confirm: too close to midnight for a same-day late dose';
  end if;

  v_d := pg_temp.mk_dose(pg_temp.mk_med(v_rosa, 'UndoLate'), now() - interval '1 hour', 'confirmed', now(), true);
  perform pg_temp.act_as(v_rosa);
  perform pg_temp.expect_error(format('select withdraw_dose(%L)', v_d), 'MDU01', 'Undo of a late confirmation');
  reset role;
  v_d := pg_temp.mk_dose(pg_temp.mk_med(v_rosa, 'UndoExpired'), now() - interval '6 hours', 'confirmed', now() - interval '5 hours');
  perform pg_temp.act_as(v_rosa);
  perform pg_temp.expect_error(format('select withdraw_dose(%L)', v_d), 'MDU01', 'Undo after the guard');

  reset role;
  v_med := pg_temp.mk_med(v_rosa, 'SkipLate');
  v_d := pg_temp.mk_dose(v_med, now() - interval '2 hours');
  update dose_events set status = 'missed' where id = v_d;
  if (select missed_at from dose_events where id = v_d) is null then
    raise exception 'FAIL D4: missed_at not stamped';
  end if;
  perform pg_temp.act_as(v_rosa);
  perform pg_temp.expect_error(format('select skip_dose(%L)', v_d), 'MDS01', 'skip a missed dose');
  reset role;
  v_d := pg_temp.mk_dose(v_med, now() - interval '3 hours');
  perform pg_temp.act_as(v_rosa);
  perform pg_temp.expect_error(format('select skip_dose(%L)', v_d), 'MDS01', 'skip after grace (alert already fired)');
end $$;

-- ---------------------------------------------------------------------------
-- 8. Stop, Start again and the iteration-2 MUST-FIX (D7)
-- ---------------------------------------------------------------------------
do $$
declare
  v_rosa   uuid := '11111111-1111-1111-1111-111111111111';
  v_med    uuid;
  v_a      uuid;
  v_b      uuid;
  v_missed uuid;
  v_conf   uuid;
  v_grace  uuid;
  v_future uuid;
  v_past   uuid;
begin
  raise notice '--- stop and start ---';
  reset role;
  v_med := pg_temp.mk_med(v_rosa, 'StopMe');
  v_missed := pg_temp.mk_dose(v_med, now() - interval '3 hours', 'missed');
  v_conf := pg_temp.mk_dose(v_med, now() - interval '5 hours', 'confirmed', now() - interval '5 hours');
  v_grace := pg_temp.mk_dose(v_med, now() - interval '5 minutes');
  v_future := pg_temp.mk_dose(v_med, now() + interval '2 hours');
  v_past := pg_temp.mk_dose(v_med, now() - interval '1 hour');
  perform pg_temp.act_as(v_rosa);
  perform stop_medicine(v_med);
  if exists (select 1 from dose_events where id in (v_grace, v_future))
     or (select count(*) from dose_events where id in (v_missed, v_conf, v_past)) <> 3 then
    raise exception 'FAIL C6: stop kept an in-grace dose or removed a recorded one';
  end if;
  perform pg_temp.expect_error(format('select stop_medicine(%L)', v_med), 'MDS03', 'stop twice');
  perform pg_temp.expect_error(format('select confirm_dose(%L, true)', v_past), 'MDO02', 'confirm a stopped medicine''s dose');
  reset role;
  if (select count(*) from v_scheduler_doses where medication_id = v_med) <> 2 then
    raise exception 'FAIL C6: v_scheduler_doses should hold only the two past-grace doses';
  end if;
  raise notice 'PASS C6: stop removes in-grace doses, keeps missed / confirmed / past grace';

  -- Priority snapshot in the scheduler view (C5).
  update medications set priority = 'low' where id = v_med;
  if (select priority from v_scheduler_doses where id = v_past) <> 'high'
     or (select grace_deadline from v_scheduler_doses where id = v_past)
        <> (select scheduled_for + interval '15 minutes' from dose_events where id = v_past) then
    raise exception 'FAIL C5: v_scheduler_doses priority is not the snapshot';
  end if;
  raise notice 'PASS C5: v_scheduler_doses priority equals the snapshot';

  perform pg_temp.act_as(v_rosa);
  perform start_medicine(v_med);
  perform pg_temp.expect_error(format('select start_medicine(%L)', v_med), 'MDS04', 'start an active medicine');

  -- MUST-FIX, on yesterday with p_now: interval 4 h from 06:00 (02:00 missed)
  -- and 4 h from 05:30; stop at 05:00, start at 06:00.
  v_a := (save_medicine('{"name":"MustFixA","dosage":"500 mg","meal_requirement":"none","priority":"high",
    "regimen":{"type":"interval","intervalHours":4,"firstDoseTime":"06:00"}}') ->> 'medication_id')::uuid;
  v_b := (save_medicine('{"name":"MustFixB","dosage":"500 mg","meal_requirement":"none","priority":"high",
    "regimen":{"type":"interval","intervalHours":4,"firstDoseTime":"05:30"}}') ->> 'medication_id')::uuid;
  reset role;
  delete from dose_events where medication_id in (v_a, v_b);
  update medications set starts_on = current_date - 2, regimen_effective_from = pg_temp.at_local(-2, '00:00')
   where id in (v_a, v_b);
  perform generate_dose_events(v_a, true, pg_temp.at_local(-1, '00:00'));
  perform generate_dose_events(v_b, true, pg_temp.at_local(-1, '00:00'));
  update dose_events set status = 'missed'
   where (medication_id = v_a and scheduled_for = pg_temp.at_local(-1, '02:00'))
      or (medication_id = v_b and scheduled_for = pg_temp.at_local(-1, '01:30'));
  perform medicine_stop(v_a, pg_temp.at_local(-1, '05:00'));
  perform medicine_stop(v_b, pg_temp.at_local(-1, '05:00'));
  perform medicine_start(v_a, pg_temp.at_local(-1, '06:00'));
  perform medicine_start(v_b, pg_temp.at_local(-1, '06:00'));
  if (select card_state from v_day_doses where medication_id = v_a and scheduled_for = pg_temp.at_local(-1, '02:00'))
       is distinct from 'notConfirmed'
     or exists (select 1 from dose_events where medication_id = v_b and scheduled_for = pg_temp.at_local(-1, '05:30'))
     or exists (select 1 from dose_events where medication_id in (v_a, v_b)
                  and scheduled_for >= pg_temp.at_local(-1, '05:00') and scheduled_for < pg_temp.at_local(-1, '06:00'))
     or not exists (select 1 from dose_events where medication_id = v_a and scheduled_for = pg_temp.at_local(-1, '06:00')) then
    raise exception 'FAIL MUST-FIX: missed-before-stop / missed-while-stopped handling is wrong';
  end if;
  raise notice 'PASS MUST-FIX: 02:00 stays notConfirmed, 05:30 (while stopped) never exists, no row before the restart';
end $$;

-- ---------------------------------------------------------------------------
-- 9. Top-up, account status and card states (C7, C10, D9)
-- ---------------------------------------------------------------------------
do $$
declare
  v_rosa   uuid := '11111111-1111-1111-1111-111111111111';
  v_miguel uuid := '22222222-2222-2222-2222-222222222222';
  v_med    uuid;
  v_ids    uuid[];
  v_total  int;
  v_d      uuid;
  v_c      uuid;
  v_n      uuid;
  v_label  text;
  v_dose   uuid;
  v_want   text;
begin
  raise notice '--- top-up, status, card states ---';
  reset role;
  select id into v_med from medications where owner_id = v_rosa and name = 'Metformin';
  select array_agg(id), count(*) into v_ids, v_total from dose_events where medication_id = v_med;
  delete from dose_events where medication_id = v_med and status = 'pending' and scheduled_for > now() + interval '10 days';
  perform pg_temp.act_as(v_rosa);
  perform top_up_my_dose_events();
  if (select count(*) from dose_events where medication_id = v_med) <> v_total
     or (select count(*) from dose_events where medication_id = v_med and id = any (v_ids))
        <> (select count(*) from dose_events where medication_id = v_med and scheduled_for <= now() + interval '10 days') then
    raise exception 'FAIL C7: top-up did not restore the horizon or changed existing ids';
  end if;
  raise notice 'PASS C7: top-up refills the horizon and keeps existing dose ids';

  reset role;
  update account_status set state = 'deactivated' where account_id = v_miguel;
  v_d := pg_temp.mk_dose((select id from medications where owner_id = v_miguel and name = 'Losartan'), now() - interval '2 hours');
  if exists (select 1 from v_scheduler_doses where id = v_d) then
    raise exception 'FAIL C10: a deactivated account''s dose still reaches the scheduler';
  end if;
  update account_status set state = 'active' where account_id = v_miguel;
  if not exists (select 1 from v_scheduler_doses where id = v_d) then
    raise exception 'FAIL C10: an active account''s overdue dose is missing from the scheduler';
  end if;
  raise notice 'PASS C10: v_scheduler_doses skips accounts that are not active';

  perform pg_temp.act_as('33333333-3333-3333-3333-333333333333');
  if (reactivate_my_account()).state <> 'active' then
    raise exception 'FAIL D3: reactivate on an active account should be a no-op';
  end if;
  reset role;
  update account_status set state = 'admin_deactivated' where account_id = '33333333-3333-3333-3333-333333333333';
  perform pg_temp.act_as('33333333-3333-3333-3333-333333333333');
  perform pg_temp.expect_error('select reactivate_my_account()', 'MDA01', 'reactivate an admin-deactivated account');
  reset role;
  update account_status set state = 'deletion_requested', deletion_due_at = now() + interval '20 days'
   where account_id = '33333333-3333-3333-3333-333333333333';
  perform pg_temp.act_as('33333333-3333-3333-3333-333333333333');
  if (cancel_my_deletion()).state <> 'active' then
    raise exception 'FAIL D3: cancel_my_deletion did not restore the account';
  end if;
  raise notice 'PASS D3: reactivate / cancel deletion follow the account state';

  -- Every card state (it-1 D2), from rows placed relative to now().
  reset role;
  v_med := pg_temp.mk_med(v_rosa, 'Cards');
  v_n := pg_temp.mk_dose(v_med, now() - interval '4 hours');
  v_c := pg_temp.mk_dose(v_med, now() - interval '3 hours', 'confirmed', now() - interval '30 minutes');
  v_d := pg_temp.mk_dose(v_med, now() + interval '10 minutes');
  for v_label, v_dose, v_want in
    select * from (values
      ('notYetOpen', pg_temp.mk_dose(pg_temp.mk_med(v_rosa, 'K1'), now() + interval '2 hours'), 'notYetOpen'),
      ('due', pg_temp.mk_dose(pg_temp.mk_med(v_rosa, 'K2'), now() + interval '10 minutes'), 'due'),
      ('guardBlocked', v_d, 'guardBlocked'),
      ('loggedRecently', v_c, 'loggedRecently'),
      ('confirmed', pg_temp.mk_dose(pg_temp.mk_med(v_rosa, 'K3'), now() - interval '6 hours', 'confirmed', now() - interval '5 hours'), 'confirmed'),
      ('skipped', pg_temp.mk_dose(pg_temp.mk_med(v_rosa, 'K4'), now(), 'skipped'), 'skipped'),
      ('notConfirmed', v_n, 'notConfirmed'),
      ('confirmedLate', pg_temp.mk_dose(pg_temp.mk_med(v_rosa, 'K5'), now() - interval '1 hour', 'confirmed', now(), true), 'confirmedLate')
    ) t (label, dose, want)
  loop
    if pg_temp.card(v_dose) is distinct from v_want then
      raise exception 'FAIL D9: % card_state is %', v_label, pg_temp.card(v_dose);
    end if;
  end loop;
  if (select late_opens_at from v_day_doses where id = v_n) is distinct from guard_until(v_c) then
    raise exception 'FAIL D9: late_opens_at should be the running guard''s end';
  end if;
  raise notice 'PASS D9: v_day_doses produces all 8 card states, and late_opens_at during a guard';

end $$;

-- ---------------------------------------------------------------------------
-- 10. Generation does not depend on the session timezone (migration 8)
-- ---------------------------------------------------------------------------
-- PostgREST sessions run in UTC. Every check above runs in Asia/Manila, which once hid an
-- eight-hour shift in slot generation, so this one deliberately runs in UTC.
set timezone to 'UTC';

do $$
declare
  v_med uuid;
  v_times text[];
begin
  raise notice '--- generation in a UTC session ---';
  perform pg_temp.act_as('11111111-1111-1111-1111-111111111111');
  v_med := (save_medicine('{"name":"TzCheck","dosage":"5 mg","meal_requirement":"none","priority":"low",
    "regimen":{"type":"daily","slots":[{"timing":{"kind":"fixed","time":"08:00"}},
      {"timing":{"kind":"fixed","time":"23:30"}},{"timing":{"kind":"window","window":"evening"}}]}}') ->> 'medication_id')::uuid;
  reset role;
  select array_agg(t order by t) into v_times from (
    select distinct to_char(scheduled_for at time zone 'Asia/Manila', 'HH24:MI') as t
      from dose_events where medication_id = v_med) times;
  if v_times <> array['08:00', '17:00', '23:30']
     or exists (select 1 from dose_events where medication_id = v_med
                  and to_char(window_ends_at at time zone 'Asia/Manila', 'HH24:MI') <> '22:00') then
    raise exception 'FAIL D6: generation in a UTC session gave Manila times %', v_times;
  end if;
  raise notice 'PASS D6: slot doses land on Manila wall-clock times from a UTC session';

  -- Review rounds 1-2: every SECURITY DEFINER function in public pins pg_temp last in its
  -- search_path, so a caller's temporary objects can never shadow what it uses.
  if exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prosecdef
      and not ('search_path=public, pg_temp' = any (coalesce(p.proconfig, '{}')))) then
    raise exception 'FAIL D2: % SECURITY DEFINER function(s) do not pin search_path = public, pg_temp',
      (select string_agg(p.proname, ', ') from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and p.prosecdef
          and not ('search_path=public, pg_temp' = any (coalesce(p.proconfig, '{}'))));
  end if;
  raise notice 'PASS D2: security definer functions pin search_path = public, pg_temp';
  raise notice '--- all checks passed ---';
end $$;

set timezone to 'Asia/Manila';
reset role;
