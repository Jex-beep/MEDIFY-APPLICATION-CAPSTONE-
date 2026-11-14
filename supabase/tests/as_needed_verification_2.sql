-- Medify — as-needed verification, part 2 (iteration 9: AN7-AN12)
--
-- Isolation from the scheduled-dose machinery, the Today payload, Record History, the switch
-- to as-needed after today's doses began (C65), erasure and grants. Every check raises on
-- failure. Same fixed users as part 1, deleted and recreated on each run:
--   cccccccc-...-0001 Nel   primary user     cccccccc-...-0002 Odie  Nel's companion
--   cccccccc-...-0003 Pia   a stranger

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

create function pg_temp.regimen(p_times text[]) returns jsonb language sql as $$
  select jsonb_build_object('type', 'daily', 'slots', (select jsonb_agg(jsonb_build_object('timing',
    jsonb_build_object('kind', 'fixed', 'time', t))) from unnest(p_times) t));
$$;

-- save_medicine as the current caller; returns the medication id.
create function pg_temp.med(p_name text, p_regimen jsonb default '{"type":"asNeeded"}')
returns uuid language sql as $$
  select (save_medicine(jsonb_build_object('name', p_name, 'dosage', '500 mg',
    'form', 'tablet', 'meal_requirement', 'none', 'priority', 'medium', 'regimen', p_regimen))
    ->> 'medication_id')::uuid;
$$;

-- As the table owner: move an intake to another moment (the pin trigger is off for that statement).
create function pg_temp.set_taken(p_id uuid, p_at timestamptz) returns void language plpgsql as $$
begin
  alter table as_needed_intakes disable trigger as_needed_intakes_pin;
  update as_needed_intakes set taken_at = p_at, created_at = p_at where id = p_id;
  alter table as_needed_intakes enable trigger as_needed_intakes_pin;
end $$;

create function pg_temp.history(p_from date, p_to date, p_outcome text default null, p_pairing uuid default null)
returns jsonb language sql as $$
  select record_history(p_from, p_to, null, p_outcome, null, 'date_desc', 100, 0, p_pairing);
$$;

do $$
begin
  perform pg_temp.mk_user('cccccccc-0000-4000-8000-000000000001', '639170009401', 'Nel');
  perform pg_temp.mk_user('cccccccc-0000-4000-8000-000000000002', '639170009402', 'Odie');
  perform pg_temp.mk_user('cccccccc-0000-4000-8000-000000000003', '639170009403', 'Pia');
  with p as (
    insert into pairings (id, primary_user_id, companion_id, invited_phone, status, responded_at, active_since)
    values ('cccccccc-2222-4000-8000-000000000001', 'cccccccc-0000-4000-8000-000000000001',
            'cccccccc-0000-4000-8000-000000000002', '+639170009402', 'active',
            now() - interval '1 day', now() - interval '1 day')
    returning id, primary_user_id, companion_id)
  insert into pairing_signals (pairing_id, primary_user_id, companion_id)
  select id, primary_user_id, companion_id from p;
end $$;

-- ---------------------------------------------------------------------------
-- AN7. Isolation, AN8. as_needed_today
-- ---------------------------------------------------------------------------
do $$
declare
  v_nel uuid := 'cccccccc-0000-4000-8000-000000000001';
  v_prn uuid; v_two uuid; v_daily uuid; v_stop uuid; v_soon uuid; v_dose uuid;
  v_a uuid := gen_random_uuid(); v_b uuid := gen_random_uuid(); v_c uuid := gen_random_uuid();
  v_old uuid := gen_random_uuid();
  v_guard timestamptz; v_signal timestamptz; n_doses int; n_sched int; n_alerts int; n_notices int;
  r jsonb; m jsonb;
begin
  raise notice '--- AN7 isolation, AN8 as_needed_today ---';
  perform pg_temp.act_as(v_nel);
  v_prn := pg_temp.med('AN8 Bravo');
  v_two := pg_temp.med('an8 alpha');
  v_stop := pg_temp.med('AN8 Stopped');
  v_soon := pg_temp.med('AN8 Tomorrow');
  v_daily := pg_temp.med('AN7 Daily', pg_temp.regimen(array['00:00']));
  reset role;
  update medications set regimen_effective_from = now() + interval '1 day' where id = v_soon;
  insert into dose_events (medication_id, owner_id, scheduled_for, schedule_kind)
  values (v_daily, v_nel, now() + interval '10 minutes', 'clock') returning id into v_dose;
  perform pg_temp.act_as(v_nel);
  perform confirm_dose(v_dose);
  reset role;
  v_guard := guard_until(v_dose);
  select count(*) into n_doses from dose_events where owner_id = v_nel;
  select count(*) into n_sched from v_scheduler_doses where owner_id = v_nel;
  select count(*) into n_alerts from alerts where primary_user_id = v_nel;
  select count(*) into n_notices from notices;
  update pairing_signals set changed_at = now() - interval '1 hour'
   where pairing_id = 'cccccccc-2222-4000-8000-000000000001';

  perform pg_temp.act_as(v_nel);
  perform record_as_needed_dose(v_prn, v_a);
  perform record_as_needed_dose(v_prn, v_b, true);
  perform record_as_needed_dose(v_prn, v_c, true);
  perform record_as_needed_dose(v_prn, v_old, true);
  perform record_as_needed_dose(v_stop, gen_random_uuid());
  perform stop_medicine(v_stop);
  perform withdraw_as_needed_dose(v_c);
  reset role;
  if (select count(*) from dose_events where owner_id = v_nel) <> n_doses
     or (select count(*) from v_scheduler_doses where owner_id = v_nel) <> n_sched
     or (select count(*) from alerts where primary_user_id = v_nel) <> n_alerts
     or (select count(*) from notices) <> n_notices then
    raise exception 'FAIL AN7: an intake reached the dose, scheduler, alert or notice tables';
  end if;
  if guard_until(v_dose) is distinct from v_guard or v_guard is null
     or (select card_state from v_day_doses where id = v_dose) <> 'loggedRecently' then
    raise exception 'FAIL AN7: the guard of a scheduled dose moved';
  end if;
  raise notice 'PASS AN7 no dose event, scheduler row, alert or notice; a scheduled guard is untouched';
  select changed_at into v_signal from pairing_signals where pairing_id = 'cccccccc-2222-4000-8000-000000000001';
  if v_signal <> now() then raise exception 'FAIL AN7: the companion signal was not bumped'; end if;
  raise notice 'PASS AN7 the companion''s open view is told to refresh (signal only)';

  perform pg_temp.set_taken(v_a, now() - interval '30 minutes');
  perform pg_temp.set_taken(v_b, now() - interval '10 minutes');
  perform pg_temp.set_taken(v_old, now() - interval '3 days');
  perform pg_temp.act_as(v_nel);
  r := as_needed_today(now() - interval '1 day', now() + interval '1 minute');
  if (r ->> 'recent_minutes')::int <> 60
     or (select string_agg(x ->> 'name', ',' order by o) from jsonb_array_elements(r -> 'medicines') with ordinality t (x, o))
        <> 'an8 alpha,AN8 Bravo' then
    raise exception 'FAIL AN8: medicines %', r;
  end if;
  raise notice 'PASS AN8 only active as-needed medicines in effect now, by name';
  m := r -> 'medicines' -> 1;
  if (m ->> 'medication_id')::uuid <> v_prn or m ->> 'dosage' <> '500 mg' or m ->> 'form' <> 'tablet'
     or m ->> 'meal_requirement' <> 'none' or (m ->> 'last_taken_at')::timestamptz <> now() - interval '10 minutes'
     or jsonb_array_length(m -> 'intakes') <> 2
     or (m -> 'intakes' -> 0 ->> 'id')::uuid <> v_b or (m -> 'intakes' -> 1 ->> 'id')::uuid <> v_a
     or (m -> 'intakes' -> 0 ->> 'undo_until')::timestamptz <> now() + interval '110 minutes' then
    raise exception 'FAIL AN8: payload %', m;
  end if;
  raise notice 'PASS AN8 newest first, withdrawn and out-of-range left out, undo_until';
  m := r -> 'medicines' -> 0;
  if m -> 'last_taken_at' <> 'null'::jsonb or m -> 'intakes' <> '[]'::jsonb then
    raise exception 'FAIL AN8: an untouched medicine %', m;
  end if;
  perform withdraw_as_needed_dose(v_a);
  perform withdraw_as_needed_dose(v_b);
  m := as_needed_today(now() - interval '1 day', now() + interval '1 minute') -> 'medicines' -> 1;
  if (m ->> 'last_taken_at')::timestamptz <> now() - interval '3 days' or m -> 'intakes' <> '[]'::jsonb then
    raise exception 'FAIL AN8: last_taken_at from an earlier day %', m;
  end if;
  raise notice 'PASS AN8 last_taken_at comes from an earlier day';
  perform pg_temp.expect_error('select as_needed_today(now() - interval ''49 hours'', now())', 'MDV01', 'AN8 over 48 hours');
  perform pg_temp.expect_error('select as_needed_today(now(), now())', 'MDV01', 'AN8 an empty range');
  perform pg_temp.expect_error('select as_needed_today(null, now())', 'MDV01', 'AN8 a null bound');
  perform pg_temp.act_as('cccccccc-0000-4000-8000-000000000002');
  if as_needed_today(now() - interval '1 day', now() + interval '1 minute') -> 'medicines' <> '[]'::jsonb then
    raise exception 'FAIL AN8: the companion sees Nel''s medicines';
  end if;
  raise notice 'PASS AN8 a companion sees only her own';
end $$;

-- ---------------------------------------------------------------------------
-- AN9. Record: History only
-- ---------------------------------------------------------------------------
do $$
declare
  v_nel  uuid := 'cccccccc-0000-4000-8000-000000000001';
  v_pair uuid := 'cccccccc-2222-4000-8000-000000000001';
  v_med uuid; v_a uuid := gen_random_uuid(); v_w uuid := gen_random_uuid();
  v_before jsonb; r jsonb; x jsonb;
begin
  raise notice '--- AN9 history ---';
  insert into dose_events (medication_id, owner_id, scheduled_for, schedule_kind, status)
  select id, v_nel, timestamptz '2026-10-04 00:00+00', 'clock', 'missed' from medications
   where owner_id = v_nel and name = 'AN7 Daily';
  perform pg_temp.act_as(v_nel);
  v_med := pg_temp.med('AN9 History');
  v_before := record_summary('2026-10-01', '2026-10-07', null);
  if record_context(null) -> 'medicines' @> jsonb_build_array(jsonb_build_object('id', v_med)) then
    raise exception 'FAIL AN9: listed before any intake';
  end if;
  perform record_as_needed_dose(v_med, v_a);
  perform record_as_needed_dose(v_med, v_w, true);
  perform withdraw_as_needed_dose(v_w);
  reset role;
  -- 3 Oct 2026 23:30 UTC is 4 Oct 07:30 in Manila: the owner's day and time are used.
  perform pg_temp.set_taken(v_a, timestamptz '2026-10-03 23:30+00');
  perform pg_temp.set_taken(v_w, timestamptz '2026-10-04 01:00+00');

  perform pg_temp.act_as(v_nel);
  r := pg_temp.history('2026-10-04', '2026-10-04');
  x := r -> 'rows' -> 1;
  if (r ->> 'total')::int <> 2 or (x ->> 'id')::uuid <> v_a or x ->> 'outcome' <> 'as_needed'
     or x ->> 'local_day' <> '2026-10-04' or x ->> 'local_time' <> '07:30' or x ->> 'period' <> 'morning'
     or x ->> 'confirmed_local_day' <> '2026-10-04' or x ->> 'confirmed_local_time' <> '07:30'
     or x ->> 'medication_name' <> 'AN9 History' or x ->> 'dosage' <> '500 mg' or x ->> 'schedule_kind' <> 'clock'
     or x -> 'skipped_local_time' <> 'null'::jsonb or x -> 'withdrawn_local_time' <> 'null'::jsonb
     or x -> 'window_name' <> 'null'::jsonb or (x ->> 'medication_id')::uuid <> v_med then
    raise exception 'FAIL AN9: history %', r;
  end if;
  raise notice 'PASS AN9 the intake is in History as as_needed at the owner''s local time; withdrawn left out';
  if (pg_temp.history('2026-10-03', '2026-10-03') ->> 'total')::int <> 0 then
    raise exception 'FAIL AN9: the intake is on the UTC day';
  end if;
  r := pg_temp.history('2026-10-04', '2026-10-04', 'as_needed');
  if (r ->> 'total')::int <> 1 or (r -> 'rows' -> 0 ->> 'id')::uuid <> v_a
     or (pg_temp.history('2026-10-04', '2026-10-04', 'not_confirmed') ->> 'total')::int <> 1 then
    raise exception 'FAIL AN9: the as_needed filter %', r;
  end if;
  r := record_history('2026-10-04', '2026-10-04', null, null, null, 'status', 100, 0, null);
  if r -> 'rows' -> 0 ->> 'outcome' <> 'not_confirmed' or r -> 'rows' -> 1 ->> 'outcome' <> 'as_needed' then
    raise exception 'FAIL AN9: the status sort %', r;
  end if;
  raise notice 'PASS AN9 p_outcome = as_needed filters to it; the status sort puts it last';
  perform pg_temp.expect_error('select pg_temp.history(''2026-10-04'', ''2026-10-04'', ''open'')', 'MDV01', 'AN9 an unknown outcome');
  if record_summary('2026-10-01', '2026-10-07', null) <> v_before
     or (v_before -> 'totals' ->> 'not_confirmed')::int <> 1 or v_before :: text like '%AN9 History%' then
    raise exception 'FAIL AN9: the summary changed with an intake: %', record_summary('2026-10-01', '2026-10-07', null);
  end if;
  raise notice 'PASS AN9 record_summary never includes an intake';
  x := record_context(null);
  if not x -> 'medicines' @> jsonb_build_array(jsonb_build_object('id', v_med, 'name', 'AN9 History'))
     or x ->> 'earliest_day' <> '2026-10-04' then
    raise exception 'FAIL AN9: context %', x;
  end if;
  raise notice 'PASS AN9 record_context lists the medicine once it has an intake; earliest_day follows';

  perform pg_temp.act_as('cccccccc-0000-4000-8000-000000000002');
  r := pg_temp.history('2026-10-04', '2026-10-04', 'as_needed', v_pair);
  if (r ->> 'total')::int <> 1 then raise exception 'FAIL AN9: the companion sees %', r; end if;
  raise notice 'PASS AN9 an active companion sees the row';
  perform pg_temp.act_as(v_nel);
  perform set_pairing_status(v_pair, 'paused');
  perform pg_temp.act_as('cccccccc-0000-4000-8000-000000000002');
  perform pg_temp.expect_error(format('select pg_temp.history(''2026-10-04'', ''2026-10-04'', null, %L)', v_pair),
    'MDP01', 'AN9 a paused pairing');
  perform pg_temp.act_as('cccccccc-0000-4000-8000-000000000003');
  perform pg_temp.expect_error(format('select pg_temp.history(''2026-10-04'', ''2026-10-04'', null, %L)', v_pair),
    'MDP01', 'AN9 a stranger');
  perform pg_temp.act_as(v_nel);
  perform set_pairing_status(v_pair, 'active');
end $$;

-- ---------------------------------------------------------------------------
-- AN10. A switch to as-needed after today's doses began (C65)
-- ---------------------------------------------------------------------------
-- Nel's timezone is one where it is now mid-morning, so "today" has hours left whenever this runs.
do $$
declare
  v_nel  uuid := 'cccccccc-0000-4000-8000-000000000001';
  v_pair uuid := 'cccccccc-2222-4000-8000-000000000001';
  v_zone text; v_local timestamp; v_today date;
  v_med uuid; v_first uuid; v_rest uuid; v_from timestamptz; r jsonb;
begin
  raise notice '--- AN10 switch ---';
  select z.name into v_zone from pg_timezone_names z
   where extract(hour from now() at time zone z.name) between 9 and 10 order by z.name limit 1;
  if v_zone is null then raise exception 'FAIL AN10: no timezone at mid-morning right now'; end if;
  update profiles set timezone = v_zone where id = v_nel;
  v_local := now() at time zone v_zone;
  v_today := v_local::date;
  v_from := v_today::timestamp at time zone v_zone;

  perform pg_temp.act_as(v_nel);
  v_med := pg_temp.med('AN10 Switch', pg_temp.regimen(array[
    to_char(v_local + interval '20 minutes', 'HH24:MI'), to_char(v_local + interval '50 minutes', 'HH24:MI')]));
  select id into v_first from dose_events where medication_id = v_med order by scheduled_for limit 1;
  select id into v_rest from dose_events where medication_id = v_med order by scheduled_for offset 1 limit 1;
  r := save_medicine(jsonb_build_object('id', v_med, 'name', 'AN10 Switch', 'dosage', '500 mg', 'form', 'tablet',
    'meal_requirement', 'none', 'priority', 'medium', 'regimen', '{"type":"asNeeded"}'::jsonb));
  if not (r ->> 'changes_start_tomorrow')::boolean
     or not (select is_as_needed and regimen_effective_from = v_from + interval '1 day' from medications where id = v_med)
     or (select count(*) from dose_events where medication_id = v_med) <> 2 then
    raise exception 'FAIL AN10: the switch gave %', r;
  end if;
  raise notice 'PASS AN10 the switch starts tomorrow; today''s two doses remain, none after';

  if (select count(*) from v_day_doses where owner_id = v_nel and medication_id = v_med
        and scheduled_for >= v_from and scheduled_for < v_from + interval '1 day') <> 2 then
    raise exception 'FAIL AN10: today''s doses left the owner''s day';
  end if;
  if as_needed_today(v_from, v_from + interval '1 day') :: text like '%AN10 Switch%' then
    raise exception 'FAIL AN10: recordable as-needed before the switch starts';
  end if;
  perform pg_temp.expect_error(format('select record_as_needed_dose(%L, gen_random_uuid())', v_med), 'MDR01',
    'AN10 not recordable as-needed today');
  perform confirm_dose(v_first);
  perform pg_temp.expect_error(format('select confirm_dose(%L)', v_rest), 'MDG01', 'AN10 the remaining dose is still guarded');
  if not exists (select 1 from v_day_doses where id = v_rest and card_state = 'guardBlocked') then
    raise exception 'FAIL AN10: the remaining dose is not shown as guarded';
  end if;
  perform pg_temp.act_as('cccccccc-0000-4000-8000-000000000002');
  if (select count(*) from jsonb_array_elements(companion_day_doses(v_pair, v_from, v_from + interval '1 day')) x
       where (x ->> 'medication_id')::uuid = v_med) <> 2 then
    raise exception 'FAIL AN10: the companion lost today''s doses (she is still alerted about them)';
  end if;
  reset role;
  if not exists (select 1 from record_doses(v_nel, v_today, v_today) d where d.id = v_first and d.outcome = 'on_time')
     or not exists (select 1 from v_scheduler_doses where id = v_rest) then
    raise exception 'FAIL AN10: the confirmed dose left Record';
  end if;
  raise notice 'PASS AN10 today''s doses stay on Today, for the companion, and in Record';

  update medications set regimen_effective_from = now() - interval '1 minute' where id = v_med;
  perform pg_temp.act_as(v_nel);
  perform record_as_needed_dose(v_med, gen_random_uuid());
  raise notice 'PASS AN10 recordable once the switch has started';
  reset role;
  update profiles set timezone = 'Asia/Manila' where id = v_nel;
end $$;

-- ---------------------------------------------------------------------------
-- AN11. Erasure, AN12. Grants
-- ---------------------------------------------------------------------------
do $$
declare
  v_nel uuid := 'cccccccc-0000-4000-8000-000000000001';
  v_med uuid; v_a uuid := gen_random_uuid(); f text;
begin
  raise notice '--- AN11 erasure, AN12 grants ---';
  perform pg_temp.act_as(v_nel);
  v_med := pg_temp.med('AN11 Erase');
  perform record_refill(v_med, 3);
  perform record_as_needed_dose(v_med, v_a);
  reset role;
  delete from as_needed_intakes where id = v_a;
  if (select count(*) from inventory_transactions
       where medication_id = v_med and reason = 'dose_confirmed' and as_needed_intake_id is null) <> 1 then
    raise exception 'FAIL AN11: the transaction did not survive with a null link';
  end if;
  delete from auth.users where id = v_nel;
  if exists (select 1 from as_needed_intakes where owner_id = v_nel) then
    raise exception 'FAIL AN11: intakes survived the account';
  end if;
  raise notice 'PASS AN11 an erased account takes its intakes; a deleted intake nulls the supply link';

  foreach f in array array[
    'record_as_needed_dose(uuid, uuid, boolean, dose_source, timestamptz)',
    'withdraw_as_needed_dose(uuid)', 'as_needed_today(timestamptz, timestamptz)',
    'record_as_needed_rows(uuid, date, date)', 'as_needed_intakes_pin()'] loop
    if has_function_privilege('anon', f, 'execute') then
      raise exception 'FAIL AN12: anon can execute %', f;
    end if;
    if has_function_privilege('authenticated', f, 'execute') <> (f not like 'record_as_needed_rows%' and f not like '%_pin()') then
      raise exception 'FAIL AN12: wrong grant to authenticated on %', f;
    end if;
  end loop;
  if has_table_privilege('anon', 'as_needed_intakes', 'select')
     or has_table_privilege('authenticated', 'as_needed_intakes', 'insert, update, delete, truncate') then
    raise exception 'FAIL AN12: table grants';
  end if;
  raise notice 'PASS AN12 anon executes nothing; the internal functions are granted to nobody';
  raise notice '--- as-needed verification part 2 passed ---';
end $$;

delete from auth.users where id in (
  'cccccccc-0000-4000-8000-000000000001', 'cccccccc-0000-4000-8000-000000000002',
  'cccccccc-0000-4000-8000-000000000003');
