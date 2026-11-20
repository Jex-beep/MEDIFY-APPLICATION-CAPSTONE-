-- Medify — stopping a medicine ends the second alert (iteration 15: E1-E5)
--
-- FR-33 escalates a dose still unconfirmed an hour after the first alert. Once the person stops
-- the medicine the dose can no longer be confirmed (MDO02), so the escalation is refused with
-- 'stopped'. The first alert of a dose already past grace still goes (it-2 D3b). Its own users:
--   ad000000-...-0001 Ada  primary user        ad000000-...-0002 Ben  Ada's companion
-- Every dose is two hours old and high priority, so both stages are due whatever the run time.
-- Runs in one transaction that is rolled back: nothing is left behind, even on a failure.
-- Every check raises on failure. Local development only.

begin;
set local timezone to 'UTC';

delete from auth.users where id::text like 'ad000000-0000-4000-8000-00000000000%';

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

create function pg_temp.expect(p_label text, p_got text, p_want text)
returns void language plpgsql as $$
begin
  if p_got is distinct from p_want then
    raise exception 'FAIL %: got % expected %', p_label, p_got, p_want;
  end if;
  raise notice 'PASS %', p_label;
end $$;

create function pg_temp.ada() returns uuid language sql as $$ select 'ad000000-0000-4000-8000-000000000001'::uuid $$;
create function pg_temp.ben() returns uuid language sql as $$ select 'ad000000-0000-4000-8000-000000000002'::uuid $$;

-- A high-priority medicine with one dose two hours ago and nothing else.
create function pg_temp.med_with_dose(p_name text)
returns uuid language plpgsql as $$
declare v uuid;
begin
  perform pg_temp.act_as(pg_temp.ada());
  v := (save_medicine(jsonb_build_object('name', p_name, 'dosage', '500 mg', 'form', 'tablet',
    'meal_requirement', 'none', 'priority', 'high',
    'regimen', '{"type":"daily","slots":[{"timing":{"kind":"fixed","time":"03:00"}}]}'::jsonb))
    ->> 'medication_id')::uuid;
  reset role;
  delete from dose_events where medication_id = v;
  insert into dose_events (medication_id, owner_id, scheduled_for, schedule_kind)
  values (v, pg_temp.ada(), now() - interval '2 hours', 'clock');
  return v;
end $$;

create function pg_temp.dose_of(p_med uuid) returns uuid language sql as $$
  select id from dose_events where medication_id = p_med and scheduled_for < now() - interval '1 hour';
$$;

create function pg_temp.alert(p_dose uuid, p_stage int) returns text language sql as $$
  select coalesce(r->>'reason', 'issued') from issue_companion_alert(p_dose, p_stage, false, now()) r;
$$;

create function pg_temp.counts(p_dose uuid) returns text language sql as $$
  select (select count(*) from alerts where dose_event_id = p_dose)::text || ' alerts, '
      || (select count(*) from notices where dose_event_id = p_dose)::text || ' notices, '
      || (select count(*) from sms_messages where dose_event_id = p_dose and kind = 'companion_alert')::text
      || ' texts';
$$;

do $$ begin
  perform pg_temp.mk_user(pg_temp.ada(), '639170009801', 'Ada Stop15');
  perform pg_temp.mk_user(pg_temp.ben(), '639170009802', 'Ben Stop15');
  with p as (
    insert into pairings (primary_user_id, companion_id, invited_phone, status, responded_at, active_since)
    values (pg_temp.ada(), pg_temp.ben(), '+639170009802', 'active', now() - interval '1 day', now() - interval '1 day')
    returning id, primary_user_id, companion_id)
  insert into pairing_signals (pairing_id, primary_user_id, companion_id)
  select id, primary_user_id, companion_id from p;
end $$;

-- E1. Stopped after the first alert: no second alert, nothing written
do $$
declare
  v_med  uuid := pg_temp.med_with_dose('E1 Test entry');
  v_dose uuid := pg_temp.dose_of(v_med);
begin
  raise notice '--- E1 stop after the first alert ---';
  perform pg_temp.expect('E1 the first alert goes', pg_temp.alert(v_dose, 1), 'issued');
  perform medicine_stop(v_med, now());
  perform pg_temp.expect('E1 the past-grace dose stays after the stop',
    (select count(*)::text from dose_events where id = v_dose), '1');
  perform pg_temp.expect('E1 the second alert is refused', pg_temp.alert(v_dose, 2), 'stopped');
  perform pg_temp.expect('E1 only the first alert exists', pg_temp.counts(v_dose), '1 alerts, 1 notices, 1 texts');
  perform pg_temp.expect('E1 asking again gives the same answer', pg_temp.alert(v_dose, 2), 'stopped');
end $$;

-- E2. Control: not stopped, the second alert goes
do $$
declare
  v_med  uuid := pg_temp.med_with_dose('E2 Active');
  v_dose uuid := pg_temp.dose_of(v_med);
begin
  raise notice '--- E2 control ---';
  perform pg_temp.expect('E2 the first alert goes', pg_temp.alert(v_dose, 1), 'issued');
  perform pg_temp.expect('E2 the second alert goes', pg_temp.alert(v_dose, 2), 'issued');
  perform pg_temp.expect('E2 two alerts', pg_temp.counts(v_dose), '2 alerts, 2 notices, 2 texts');
end $$;

-- E3. Stopped before the first alert went: the first still goes (it-2 D3b), the second does not
do $$
declare
  v_med  uuid := pg_temp.med_with_dose('E3 Stopped early');
  v_dose uuid := pg_temp.dose_of(v_med);
begin
  raise notice '--- E3 stop before the first alert ---';
  perform medicine_stop(v_med, now());
  perform pg_temp.expect('E3 the first alert still goes', pg_temp.alert(v_dose, 1), 'issued');
  perform pg_temp.expect('E3 the second alert is refused', pg_temp.alert(v_dose, 2), 'stopped');
  perform pg_temp.expect('E3 one alert', pg_temp.counts(v_dose), '1 alerts, 1 notices, 1 texts');
end $$;

-- E4. Stopped, then started again: the dose can be confirmed again, so the escalation goes
do $$
declare
  v_med  uuid := pg_temp.med_with_dose('E4 Restarted');
  v_dose uuid := pg_temp.dose_of(v_med);
begin
  raise notice '--- E4 stop then start again ---';
  perform pg_temp.expect('E4 the first alert goes', pg_temp.alert(v_dose, 1), 'issued');
  perform medicine_stop(v_med, now());
  perform medicine_start(v_med, now());
  perform pg_temp.expect('E4 the second alert goes', pg_temp.alert(v_dose, 2), 'issued');
  -- A resolved dose of a stopped medicine answers 'resolved', not 'stopped'.
  update dose_events set status = 'skipped', skipped_at = now() where id = v_dose;
  perform medicine_stop(v_med, now());
  perform pg_temp.expect('E4 a resolved dose is still resolved', pg_temp.alert(v_dose, 2), 'resolved');
end $$;

-- E5. Privileges unchanged
do $$
declare v_cfg text[];
begin
  raise notice '--- E5 privileges ---';
  perform pg_temp.expect('E5 anon cannot issue alerts',
    has_function_privilege('anon', 'issue_companion_alert(uuid,int,boolean,timestamptz)', 'execute')::text, 'false');
  perform pg_temp.expect('E5 a signed-in account cannot issue alerts',
    has_function_privilege('authenticated', 'issue_companion_alert(uuid,int,boolean,timestamptz)', 'execute')::text, 'false');
  perform pg_temp.expect('E5 the server can issue alerts',
    has_function_privilege('service_role', 'issue_companion_alert(uuid,int,boolean,timestamptz)', 'execute')::text, 'true');
  select p.proconfig into v_cfg from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'issue_companion_alert';
  perform pg_temp.expect('E5 search_path pinned', (v_cfg @> array['search_path=public, pg_temp'])::text, 'true');
  raise notice 'stop escalation verification passed';
end $$;

rollback;
