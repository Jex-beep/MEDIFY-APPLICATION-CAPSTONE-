-- Medify — offline verification, part 1 (iteration 11: helpers, OF1-OF4)
--
-- Part 2 (offline_verification_2.sql) runs in the same session: db:verify concatenates them.
--
-- record_dose_action: idempotent replay, the tap's time from the phone's elapsed time, every
-- dose rule at that time, the follow-up to a companion who was alerted, and the ledger's RLS.
-- Every check raises on failure. Uses its own fixed users, deleted and recreated on each run:
--   dddddddd-...-0001 Quinn  +639170009501  primary user
--   dddddddd-...-0002 Rey    +639170009502  Quinn's companion (active pairing)
--   dddddddd-...-0003 Sol    +639170009503  a stranger
-- Quinn's time zone is chosen so that her local time is about noon, so no dose used here
-- crosses her midnight (the late deadline) whatever time the file runs.

set timezone to 'UTC';

delete from auth.users where id in (
  'dddddddd-0000-4000-8000-000000000001', 'dddddddd-0000-4000-8000-000000000002',
  'dddddddd-0000-4000-8000-000000000003');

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

create function pg_temp.q() returns uuid language sql as $$ select 'dddddddd-0000-4000-8000-000000000001'::uuid $$;

-- A medicine of Quinn's with no generated doses (called as the table owner).
create function pg_temp.med(p_name text, p_priority text default 'medium')
returns uuid language plpgsql as $$
declare v uuid;
begin
  perform pg_temp.act_as(pg_temp.q());
  v := (save_medicine(jsonb_build_object('name', p_name, 'dosage', '500 mg', 'form', 'tablet',
    'meal_requirement', 'none', 'priority', p_priority,
    'regimen', '{"type":"daily","slots":[{"timing":{"kind":"fixed","time":"03:00"}}]}'::jsonb))
    ->> 'medication_id')::uuid;
  reset role;
  delete from dose_events where medication_id = v;
  return v;
end $$;

create function pg_temp.dose(p_med uuid, p_at timestamptz)
returns uuid language sql as $$
  insert into dose_events (medication_id, owner_id, scheduled_for, schedule_kind)
  values (p_med, pg_temp.q(), p_at, 'clock') returning id;
$$;

-- Quinn sends an action tapped p_ago before now, with a phone clock that is p_skew off.
create function pg_temp.act(p_req uuid, p_dose uuid, p_action text, p_ago interval,
                            p_skew interval default interval '5 hours')
returns jsonb language plpgsql as $$
declare r jsonb;
begin
  perform pg_temp.act_as(pg_temp.q());
  r := record_dose_action(p_req, p_dose, p_action, now() + p_skew - p_ago, now() + p_skew, pg_temp.q());
  reset role;
  return r;
end $$;

create function pg_temp.act_sql(p_dose uuid, p_action text, p_acted timestamptz, p_sent timestamptz,
                                p_owner uuid default null, p_req uuid default null)
returns text language sql as $$
  select format('select record_dose_action(%L::uuid, %L::uuid, %L, %L::timestamptz, %L::timestamptz, %L::uuid)',
    coalesce(p_req, gen_random_uuid()), p_dose, p_action, p_acted, p_sent, coalesce(p_owner, pg_temp.q()));
$$;

-- iso_utc keeps milliseconds; stored times keep microseconds.
create function pg_temp.same(a timestamptz, b timestamptz) returns boolean language sql as $$
  select abs(extract(epoch from (a - b))) < 0.001;
$$;

create function pg_temp.late_notices(p_dose uuid) returns int language sql as $$
  select count(*)::int from notices where dose_event_id = p_dose and kind = 'dose_confirmed_late';
$$;

do $$
declare
  v_hour int := extract(hour from now() at time zone 'UTC')::int;
  v_k int := 12 - v_hour;
  v_zone text := 'Etc/GMT' || case when v_k > 0 then '-' || v_k when v_k < 0 then '+' || (-v_k) else '' end;
begin
  perform pg_temp.mk_user(pg_temp.q(), '639170009501', 'Quinn');
  perform pg_temp.mk_user('dddddddd-0000-4000-8000-000000000002', '639170009502', 'Rey');
  perform pg_temp.mk_user('dddddddd-0000-4000-8000-000000000003', '639170009503', 'Sol');
  update profiles set timezone = v_zone where id = pg_temp.q();
  with p as (
    insert into pairings (primary_user_id, companion_id, invited_phone, status, responded_at, active_since)
    values (pg_temp.q(), 'dddddddd-0000-4000-8000-000000000002',
            '+639170009502', 'active', now() - interval '1 day', now() - interval '1 day')
    returning id, primary_user_id, companion_id)
  insert into pairing_signals (pairing_id, primary_user_id, companion_id)
  select id, primary_user_id, companion_id from p;
end $$;

-- ---------------------------------------------------------------------------
-- OF2. Confirm at the tap's time, OF3. Replay, OF4. Another account
-- ---------------------------------------------------------------------------
do $$
declare
  v_med uuid := pg_temp.med('OF2 Med');
  v_dose uuid;
  v_req uuid := 'dddddddd-1111-4000-8000-000000000001';
  v_other uuid;
  r jsonb; r2 jsonb; d dose_events;
begin
  raise notice '--- OF2 confirm, OF3 replay, OF4 another account ---';
  v_dose := pg_temp.dose(v_med, now() - interval '20 minutes');
  perform pg_temp.act_as(pg_temp.q());
  perform record_refill(v_med, 10);
  reset role;

  -- The phone's clock is 5 hours fast; the tap was 5 minutes before the send.
  r := pg_temp.act(v_req, v_dose, 'confirm', interval '5 minutes');
  select * into d from dose_events where id = v_dose;
  if d.status <> 'confirmed' or d.confirmed_at <> now() - interval '5 minutes' or d.confirmed_late
     or d.client_recorded_at <> now() + interval '5 hours' - interval '5 minutes' or d.source <> 'mobile' then
    raise exception 'FAIL OF2: stored dose %', to_jsonb(d);
  end if;
  if (r ->> 'replayed')::boolean or not pg_temp.same((r ->> 'acted_at')::timestamptz, d.confirmed_at) then
    raise exception 'FAIL OF2: result %', r;
  end if;
  raise notice 'PASS OF2 confirmed at the tap (server now - phone elapsed), not the phone clock';
  if (select remaining_units from inventory where medication_id = v_med) <> 9
     or (select count(*) from dose_action_requests where id = v_req) <> 1 then
    raise exception 'FAIL OF2: supply or ledger';
  end if;
  raise notice 'PASS OF2 one ledger row, supply 10 -> 9';

  r2 := pg_temp.act(v_req, v_dose, 'confirm', interval '1 minute');
  if not (r2 ->> 'replayed')::boolean or r2 ->> 'acted_at' <> r ->> 'acted_at'
     or (select remaining_units from inventory where medication_id = v_med) <> 9
     or (select count(*) from dose_action_requests where dose_event_id = v_dose) <> 1
     or (select confirmed_at from dose_events where id = v_dose) <> d.confirmed_at then
    raise exception 'FAIL OF3: replay gave %', r2;
  end if;
  raise notice 'PASS OF3 the same request id again: replayed, nothing changed, no second decrement';

  v_other := pg_temp.dose(v_med, now());
  perform pg_temp.act_as(pg_temp.q());
  perform pg_temp.expect_error(pg_temp.act_sql(v_dose, 'skip', now(), now(), null, v_req), 'MDO01',
    'OF3 the same id for another action');
  perform pg_temp.expect_error(pg_temp.act_sql(v_other, 'confirm', now(), now(), null, v_req),
    'MDO01', 'OF3 the same id for another dose');
  perform pg_temp.act_as('dddddddd-0000-4000-8000-000000000003');
  perform pg_temp.expect_error(pg_temp.act_sql(v_dose, 'confirm', now(), now(),
    'dddddddd-0000-4000-8000-000000000003', v_req), 'MDO01', 'OF3 the same id from a stranger');
  perform pg_temp.expect_error(pg_temp.act_sql(v_dose, 'confirm', now(), now()), 'MDO03',
    'OF4 Quinn''s queue sent under Sol''s session');
  perform pg_temp.act_as(pg_temp.q());
  perform pg_temp.expect_error(pg_temp.act_sql(v_dose, 'take', now(), now()), 'MDV01', 'OF4 unknown action');
  reset role;
end $$;

-- ---------------------------------------------------------------------------
-- OF1. The ledger's RLS and grants
-- ---------------------------------------------------------------------------
do $$
declare n int;
begin
  raise notice '--- OF1 RLS and grants ---';
  if not (select relrowsecurity from pg_class where oid = 'dose_action_requests'::regclass) then
    raise exception 'FAIL OF1: RLS is off';
  end if;
  perform pg_temp.act_as(pg_temp.q());
  select count(*) into n from dose_action_requests;
  if n <> 1 then raise exception 'FAIL OF1: the owner reads % of 1', n; end if;
  perform pg_temp.expect_error(
    'insert into dose_action_requests (id, owner_id, dose_event_id, action, acted_at, client_recorded_at, client_sent_at)
     select gen_random_uuid(), owner_id, dose_event_id, action, acted_at, acted_at, acted_at from dose_action_requests',
    '42501', 'OF1 direct insert');
  perform pg_temp.expect_error('update dose_action_requests set acted_at = now()', '42501', 'OF1 direct update');
  perform pg_temp.expect_error('delete from dose_action_requests', '42501', 'OF1 direct delete');
  perform pg_temp.act_as('dddddddd-0000-4000-8000-000000000002');
  select count(*) into n from dose_action_requests;
  if n <> 0 then raise exception 'FAIL OF1: the companion reads % rows', n; end if;
  reset role;
  if has_function_privilege('anon',
       'record_dose_action(uuid, uuid, text, timestamptz, timestamptz, uuid, dose_source)', 'execute')
     or not has_function_privilege('authenticated',
       'record_dose_action(uuid, uuid, text, timestamptz, timestamptz, uuid, dose_source)', 'execute')
     or has_function_privilege('authenticated', 'assert_confirmable_at(dose_events, timestamptz)', 'execute') then
    raise exception 'FAIL OF1: grants';
  end if;
  if exists (select 1 from pg_proc p where p.prosecdef and p.proname in
       ('record_dose_action', 'assert_confirmable_at', 'assert_skippable_at', 'dose_guard_conflict_at',
        'dose_events_late_notice')
       and not exists (select 1 from unnest(p.proconfig) c where c = 'search_path=public, pg_temp')) then
    raise exception 'FAIL OF1: a definer function without search_path = public, pg_temp';
  end if;
  raise notice 'PASS OF1 owner-only reads, no direct writes, anon cannot call, search_path pinned';
end $$;

