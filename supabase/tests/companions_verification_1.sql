-- Medify — companions verification, part 1 (iteration 4: V1-V6)
--
-- Normalisation, invitations, the invitee and stranger paths, one live companion, the
-- view-only companion reads (FR-25, NFR-17) and losing access. Every check raises on
-- failure. Uses its own fixed users, deleted and recreated on each run:
--   4444... Pia    +639170009001  primary user
--   5555... Carlo  +639170009002  companion
--   6666... Sam    +639170009003  stranger
--   7777... Uma    +639170009004  phone NOT confirmed

\set ON_ERROR_STOP on
set client_min_messages to notice;
set timezone to 'Asia/Manila';

delete from auth.users where id in (
  '44444444-4444-4444-4444-444444444444', '55555555-5555-5555-5555-555555555555',
  '66666666-6666-6666-6666-666666666666', '77777777-7777-7777-7777-777777777777');

create function pg_temp.mk_user(p_id uuid, p_phone text, p_name text, p_confirmed boolean default true)
returns void language plpgsql as $$
begin
  insert into auth.users (
    instance_id, id, aud, role, phone, phone_confirmed_at, encrypted_password,
    created_at, updated_at, raw_app_meta_data, raw_user_meta_data, is_super_admin,
    confirmation_token, recovery_token, email_change, email_change_token_new,
    email_change_token_current, phone_change, phone_change_token, reauthentication_token
  ) values (
    '00000000-0000-0000-0000-000000000000', p_id, 'authenticated', 'authenticated',
    p_phone, case when p_confirmed then now() end, crypt('password123', gen_salt('bf')), now(), now(),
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

create function pg_temp.keys(p jsonb) returns text language sql as $$
  select string_agg(k, ',' order by k) from jsonb_object_keys(p) k;
$$;

-- ---------------------------------------------------------------------------
-- V1. Normalisation: the same cases as src/lib/phone.test.ts PH_MOBILE_CASES
-- ---------------------------------------------------------------------------
do $$
declare
  r record;
begin
  raise notice '--- V1 normalisation ---';
  for r in select * from (values
    ('0917 555 0134', '+639175550134'), ('09175550134', '+639175550134'),
    ('+63 917 555 0134', '+639175550134'), ('639175550134', '+639175550134'),
    ('0917-555-0134', '+639175550134'), ('(0917) 555.0134', '+639175550134'),
    ('0817 555 0134', null), ('0917555013', null), ('0917 555 013a', null),
    ('+1 917 555 0134', null), ('', null), ('091755501345', null)) t (input, want)
  loop
    if normalize_ph_mobile(r.input) is distinct from r.want then
      raise exception 'FAIL V1: % gave %', r.input, normalize_ph_mobile(r.input);
    end if;
  end loop;
  raise notice 'PASS V1: normalize_ph_mobile matches the app on all 12 cases';
end $$;

-- ---------------------------------------------------------------------------
-- V2. Invite
-- ---------------------------------------------------------------------------
do $$
declare
  v_pia uuid := '44444444-4444-4444-4444-444444444444';
  v_sam uuid := '66666666-6666-6666-6666-666666666666';
  r1 jsonb;
  r2 jsonb;
  n0 int;
  i  int;
begin
  raise notice '--- V2 invite ---';
  perform pg_temp.mk_user(v_pia, '639170009001', 'Pia');
  perform pg_temp.mk_user('55555555-5555-5555-5555-555555555555', '639170009002', 'Carlo');
  perform pg_temp.mk_user(v_sam, '639170009003', 'Sam');
  perform pg_temp.mk_user('77777777-7777-7777-7777-777777777777', '639170009004', 'Uma', false);

  perform pg_temp.act_as(v_pia);
  perform pg_temp.expect_error('select invite_companion(''0917 555'')', 'MDP02', 'V2 invalid number');
  perform pg_temp.expect_error('select invite_companion(''0917 000 9001'')', 'MDP04', 'V2 own number');

  select count(*) into n0 from pairings where primary_user_id = v_pia;
  r1 := invite_companion('0917 000 9077');             -- no account
  if (select count(*) from pairings where primary_user_id = v_pia) <> n0 + 1 then
    raise exception 'FAIL V2: unregistered invite did not add one row';
  end if;
  r2 := invite_companion('09170009002');               -- Carlo's account
  if (select count(*) from pairings where primary_user_id = v_pia) <> n0 + 2 then
    raise exception 'FAIL V2: registered invite did not add one row';
  end if;
  if pg_temp.keys(r1) <> pg_temp.keys(r2) or pg_temp.keys(r1) <> 'id,invited_at,invited_phone' then
    raise exception 'FAIL V2: responses differ: % vs %', pg_temp.keys(r1), pg_temp.keys(r2);
  end if;
  raise notice 'PASS V2: registered and unregistered numbers get the same answer and one row each';

  if (select status::text || '/' || ended_by from pairings where id = (r1 ->> 'id')::uuid) <> 'revoked/primary' then
    raise exception 'FAIL V2: the second invite did not revoke the first';
  end if;
  raise notice 'PASS V2: a new request replaces the outstanding one';

  perform pg_temp.expect_error(format(
    'insert into pairings (primary_user_id, invited_phone) values (%L, %L)', v_pia, '+639170009088'),
    '42501', 'V2 direct insert refused');

  reset role;
  update account_status set state = 'deactivated' where account_id = v_pia;
  perform pg_temp.act_as(v_pia);
  perform pg_temp.expect_error('select invite_companion(''09170009088'')', 'MDA02', 'V2 deactivated caller');
  reset role;
  update account_status set state = 'active' where account_id = v_pia;

  -- Rate limit, on Sam so Pia keeps her allowance.
  perform pg_temp.act_as(v_sam);
  for i in 1..5 loop
    perform invite_companion('0917 000 908' || i);
  end loop;
  perform pg_temp.expect_error('select invite_companion(''09170009089'')', 'MDP03', 'V2 sixth request in 24 h');
  reset role;
end $$;

-- ---------------------------------------------------------------------------
-- V3. Invitee and stranger
-- ---------------------------------------------------------------------------
do $$
declare
  v_pia   uuid := '44444444-4444-4444-4444-444444444444';
  v_carlo uuid := '55555555-5555-5555-5555-555555555555';
  v_sam   uuid := '66666666-6666-6666-6666-666666666666';
  v_uma   uuid := '77777777-7777-7777-7777-777777777777';
  v_pair  uuid;
  v_old   uuid;
  v_before pairings;
  v_after  pairings;
  r       record;
begin
  raise notice '--- V3 invitee and stranger ---';
  select id into v_pair from pairings where primary_user_id = v_pia and status = 'invited';

  perform pg_temp.act_as(v_sam);
  if (select count(*) from pairings where id = v_pair) <> 0
     or (select count(*) from my_pairings() m where m.id = v_pair) <> 0 then
    raise exception 'FAIL V3: Sam sees Pia''s request';
  end if;
  perform pg_temp.expect_error(format('select accept_pairing(%L)', v_pair), 'MDP01', 'V3 stranger accepts');

  -- A number that is not confirmed matches nothing.
  reset role;
  insert into pairings (primary_user_id, invited_phone) values (v_carlo, '+639170009004') returning id into v_old;
  perform pg_temp.act_as(v_uma);
  if (select count(*) from pairings where id = v_old) <> 0 or (select count(*) from my_pairings()) <> 0 then
    raise exception 'FAIL V3: an unconfirmed phone sees a request';
  end if;
  perform pg_temp.expect_error(format('select accept_pairing(%L)', v_old), 'MDP01', 'V3 unconfirmed phone accepts');
  reset role;
  delete from pairings where id = v_old;

  perform pg_temp.act_as(v_carlo);
  select * into r from my_pairings() m where m.id = v_pair;
  if r.role is distinct from 'invitee' or r.counterpart_name <> 'Pia' or r.invited_phone is not null then
    raise exception 'FAIL V3: Carlo''s invitee row is %', r;
  end if;
  raise notice 'PASS V3: the invitee sees the request with Pia''s name and no number';
  perform pg_temp.expect_no_write(format('update pairings set status = ''active'' where id = %L', v_pair), 'V3 invitee sets status');
  perform pg_temp.expect_no_write(format('update pairings set companion_id = %L where id = %L', v_carlo, v_pair), 'V3 invitee sets companion_id');
  perform pg_temp.expect_no_write(format('update pairings set invited_phone = ''+639170009055'' where id = %L', v_pair), 'V3 invitee sets invited_phone');
  perform pg_temp.expect_no_write(format('update pairings set primary_user_id = %L where id = %L', v_carlo, v_pair), 'V3 invitee sets primary_user_id');

  reset role;
  perform pg_temp.expect_error(format('update pairings set invited_phone = ''+639170009055'' where id = %L', v_pair),
    '42501', 'V3 postgres rewrites invited_phone (pin trigger)');

  -- An expired request is invisible and cannot be accepted.
  insert into pairings (primary_user_id, invited_phone, invited_at)
  values (v_uma, '+639170009002', now() - interval '15 days') returning id into v_old;
  perform pg_temp.act_as(v_carlo);
  if (select count(*) from pairings where id = v_old) <> 0 or (select count(*) from my_pairings() m where m.id = v_old) <> 0 then
    raise exception 'FAIL V3: an expired request is visible';
  end if;
  perform pg_temp.expect_error(format('select accept_pairing(%L)', v_old), 'MDP01', 'V3 accept an expired request');
  reset role;
  delete from pairings where id = v_old;

  -- C21: no name before acceptance.
  perform pg_temp.act_as(v_pia);
  select * into r from my_pairings() m where m.id = v_pair;
  if r.counterpart_name is not null or r.invited_phone <> '+639170009002' or r.status <> 'invited' then
    raise exception 'FAIL C21: Pia''s request row is %', r;
  end if;

  reset role;
  select * into v_before from pairings where id = v_pair;
  perform pg_temp.act_as(v_carlo);
  perform accept_pairing(v_pair);
  reset role;
  select * into v_after from pairings where id = v_pair;
  if (to_jsonb(v_before) - array['companion_id', 'status', 'responded_at', 'active_since'])
       <> (to_jsonb(v_after) - array['companion_id', 'status', 'responded_at', 'active_since'])
     or v_after.status <> 'active' or v_after.companion_id <> v_carlo or v_after.active_since is null
     or not exists (select 1 from pairing_signals where pairing_id = v_pair and companion_id = v_carlo) then
    raise exception 'FAIL V3: accept changed % -> %', v_before, v_after;
  end if;
  raise notice 'PASS V3: accept changes only companion_id, status, responded_at, active_since; signal row exists';

  perform pg_temp.act_as(v_pia);
  perform pg_temp.expect_error('select invite_companion(''0917 000 9002'')', 'MDP05', 'V2 invite the live companion');
  perform invite_companion('09170009003');
  perform pg_temp.act_as(v_sam);
  perform decline_pairing((select m.id from my_pairings() m where m.role = 'invitee'));
  perform pg_temp.act_as(v_pia);
  if (select count(*) from my_pairings() m
       where m.role = 'primary' and m.status = 'declined' and m.counterpart_name is null
         and m.invited_phone = '+639170009003') <> 1
     or (select m.counterpart_name from my_pairings() m where m.id = v_pair) <> 'Carlo' then
    raise exception 'FAIL C21: a decline revealed a name, or the companion row is wrong';
  end if;
  raise notice 'PASS C21: the primary user never sees a name for a request or a decline';
  reset role;
end $$;

-- ---------------------------------------------------------------------------
-- V4. One live companion
-- ---------------------------------------------------------------------------
do $$
declare
  v_pia   uuid := '44444444-4444-4444-4444-444444444444';
  v_carlo uuid := '55555555-5555-5555-5555-555555555555';
  v_sam   uuid := '66666666-6666-6666-6666-666666666666';
  v_carlo_pair uuid;
begin
  raise notice '--- V4 one live companion ---';
  select id into v_carlo_pair from pairings where primary_user_id = v_pia and status = 'active';
  perform pg_temp.act_as(v_pia);
  perform invite_companion('09170009003');
  perform pg_temp.act_as(v_sam);
  perform accept_pairing((select m.id from my_pairings() m where m.role = 'invitee'));
  reset role;
  if (select status::text || '/' || ended_by from pairings where id = v_carlo_pair) <> 'revoked/replaced'
     or (select count(*) from pairings where primary_user_id = v_pia and status in ('active', 'paused')) <> 1 then
    raise exception 'FAIL V4: accepting did not replace the old companion';
  end if;
  raise notice 'PASS V4: accepting replaces the live companion (ended_by replaced), one live row';

  perform pg_temp.expect_error(format(
    'insert into pairings (primary_user_id, companion_id, invited_phone, status) values (%L, %L, %L, %L)',
    v_pia, v_carlo, '+639170009002', 'active'), '23505', 'V4 second live pairing (unique index)');

  -- Carlo becomes the companion again for V5.
  perform pg_temp.act_as(v_pia);
  perform invite_companion('09170009002');
  perform pg_temp.act_as(v_carlo);
  perform accept_pairing((select m.id from my_pairings() m where m.role = 'invitee'));
  reset role;
end $$;

-- ---------------------------------------------------------------------------
-- V5. Companion reads, view only (FR-25, NFR-17)
-- ---------------------------------------------------------------------------
do $$
declare
  v_pia   uuid := '44444444-4444-4444-4444-444444444444';
  v_carlo uuid := '55555555-5555-5555-5555-555555555555';
  v_pair  uuid;
  v_med   uuid;
  v_dose  uuid;
  v_meds  jsonb;
  v_doses jsonb;
  v_snap  text;
  v_q     text;
begin
  raise notice '--- V5 companion reads ---';
  select id into v_pair from pairings where primary_user_id = v_pia and status = 'active' and companion_id = v_carlo;
  perform pg_temp.act_as(v_pia);
  v_med := (save_medicine('{"name":"Metformin","dosage":"500 mg","form":"tablet","meal_requirement":"none",
    "priority":"high","regimen":{"type":"daily","slots":[{"timing":{"kind":"fixed","time":"08:00"}}]}}') ->> 'medication_id')::uuid;
  reset role;
  v_dose := pg_temp.mk_dose(v_med, now() + interval '10 minutes');
  select string_agg(id::text || status::text, ',' order by id) into v_snap from dose_events where owner_id = v_pia;

  perform pg_temp.act_as(v_carlo);
  v_meds := companion_medicines(v_pair);
  if jsonb_array_length(v_meds) <> 1
     or pg_temp.keys(v_meds -> 0) <> 'dosage,form,id,is_as_needed,meal_requirement,name,priority,regimen'
     or v_meds -> 0 -> 'regimen' ->> 'type' <> 'daily' then
    raise exception 'FAIL V5: companion_medicines gave %', v_meds;
  end if;
  v_doses := companion_day_doses(v_pair, now() - interval '12 hours', now() + interval '12 hours');
  if not exists (select 1 from jsonb_array_elements(v_doses) e where (e ->> 'id')::uuid = v_dose)
     or pg_temp.keys(v_doses -> 0) <> 'card_state,confirmed_at,confirmed_late,dosage,id,medication_id,medication_name,opens_at,schedule_kind,scheduled_for,skipped_at,window_ends_at,window_name' then
    raise exception 'FAIL V5: companion_day_doses gave %', v_doses -> 0;
  end if;
  raise notice 'PASS V5: the companion reads exactly the FR-25 fields (no inventory, versions or history)';
  perform pg_temp.expect_error(format('select companion_day_doses(%L, now(), now() + interval ''49 hours'')', v_pair),
    'MDV01', 'V5 range over 48 h');

  foreach v_q in array array[
    format('select count(*) from medications where owner_id = %L', v_pia),
    format('select count(*) from dose_events where owner_id = %L', v_pia),
    format('select count(*) from schedule_entries where medication_id = %L', v_med),
    format('select count(*) from regimen_steps where medication_id = %L', v_med),
    format('select count(*) from inventory where medication_id = %L', v_med),
    format('select count(*) from medication_regimen_versions where owner_id = %L', v_pia),
    format('select count(*) from dose_status_history where owner_id = %L', v_pia),
    format('select count(*) from alerts where primary_user_id = %L', v_pia),
    format('select count(*) from profiles where id = %L', v_pia),
    format('select count(*) from account_status where account_id = %L', v_pia),
    format('select count(*) from v_day_doses where owner_id = %L', v_pia)]
  loop
    declare n int;
    begin
      execute v_q into n;
      if n <> 0 then raise exception 'FAIL NFR-17: % returned % rows to the companion', v_q, n; end if;
    end;
  end loop;
  raise notice 'PASS NFR-17: the companion''s direct reads of Pia''s tables and views return 0 rows';

  perform pg_temp.expect_error(format('select confirm_dose(%L)', v_dose), 'MDO01', 'V5 companion confirms');
  perform pg_temp.expect_error(format('select skip_dose(%L)', v_dose), 'MDO01', 'V5 companion skips');
  perform pg_temp.expect_error(format('select withdraw_dose(%L)', v_dose), 'MDO01', 'V5 companion withdraws');
  perform pg_temp.expect_error(format('select stop_medicine(%L)', v_med), 'MDO01', 'V5 companion stops');
  perform pg_temp.expect_error(format('select start_medicine(%L)', v_med), 'MDO01', 'V5 companion starts');
  perform pg_temp.expect_error(format('select save_medicine(%L)', jsonb_build_object('id', v_med, 'name', 'X',
    'dosage', '1 mg', 'meal_requirement', 'none', 'priority', 'low', 'regimen', '{"type":"asNeeded"}'::jsonb)),
    'MDO01', 'V5 companion saves over a medicine');
  reset role;
  if (select string_agg(id::text || status::text, ',' order by id) from dose_events where owner_id = v_pia) <> v_snap
     or (select name from medications where id = v_med) <> 'Metformin' then
    raise exception 'FAIL V5: Pia''s rows changed during the companion''s attempts';
  end if;

  perform pg_temp.act_as('66666666-6666-6666-6666-666666666666');
  perform pg_temp.expect_error(format('select companion_medicines(%L)', v_pair), 'MDP01', 'V5 stranger reads medicines');
  perform pg_temp.expect_error(format('select companion_day_doses(%L, now(), now() + interval ''1 hour'')', v_pair),
    'MDP01', 'V5 stranger reads doses');
  reset role;
end $$;

-- ---------------------------------------------------------------------------
-- V6. Losing access
-- ---------------------------------------------------------------------------
do $$
declare
  v_pia   uuid := '44444444-4444-4444-4444-444444444444';
  v_carlo uuid := '55555555-5555-5555-5555-555555555555';
  v_pair  uuid;
  v_since timestamptz;
  v_sql   text;
begin
  raise notice '--- V6 losing access ---';
  select id, active_since into v_pair, v_since from pairings
   where primary_user_id = v_pia and status = 'active' and companion_id = v_carlo;
  v_sql := format('select companion_day_doses(%L, now(), now() + interval ''1 hour'')', v_pair);

  perform pg_temp.act_as(v_pia);
  perform set_pairing_status(v_pair, 'paused');
  perform pg_temp.act_as(v_carlo);
  perform pg_temp.expect_error(v_sql, 'MDP01', 'V6 read right after a pause');
  perform pg_temp.act_as(v_pia);
  -- active_since moves even within one transaction: it was set earlier.
  perform set_pairing_status(v_pair, 'active');
  perform pg_temp.act_as(v_carlo);
  execute v_sql;
  reset role;
  if (select active_since from pairings where id = v_pair) <= v_since then
    raise exception 'FAIL V6: resume did not move active_since';
  end if;
  raise notice 'PASS V6: resume restores access and moves active_since';
  perform pg_temp.act_as(v_pia);
  perform set_pairing_status(v_pair, 'revoked');
  perform pg_temp.act_as(v_carlo);
  perform pg_temp.expect_error(v_sql, 'MDP01', 'V6 read after the end');

  -- The companion steps back.
  reset role;
  insert into pairings (primary_user_id, companion_id, invited_phone, status, responded_at, active_since)
  values (v_pia, v_carlo, '+639170009002', 'active', now(), now()) returning id into v_pair;
  perform pg_temp.act_as(v_pia);
  perform pg_temp.expect_error(format('select leave_pairing(%L)', v_pair), 'MDP01', 'V6 primary calls leave_pairing');
  perform pg_temp.act_as(v_carlo);
  perform pg_temp.expect_error(format('select set_pairing_status(%L, ''paused'')', v_pair), 'MDP01',
    'V6 companion calls set_pairing_status');
  perform leave_pairing(v_pair);
  reset role;
  if (select status::text || '/' || ended_by from pairings where id = v_pair) <> 'revoked/companion'
     or not exists (select 1 from notices where recipient_id = v_pia and kind = 'companion_left'
                      and pairing_id = v_pair and payload ->> 'companion_name' = 'Carlo') then
    raise exception 'FAIL V6: leave_pairing did not end the pairing or notify Pia';
  end if;
  raise notice 'PASS V6: the companion can step back; Pia gets a companion_left notice';
  raise notice '--- companions part 1 passed ---';
end $$;

reset role;
