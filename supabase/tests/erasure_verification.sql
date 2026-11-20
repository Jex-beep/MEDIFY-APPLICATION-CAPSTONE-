-- Medify — immediate erasure on a participant's request (iteration 15: X1-X4; pp. 121, 123)
--
-- Only the deployment's service role can look an account up by number or erase it; the number
-- must match the account; a named operator is logged; administrators are refused; any other
-- state is erased at once. Its own users:
--   af000000-...-0001 Ada  active primary user, one medicine, paired with Ben
--   af000000-...-0002 Ben  Ada's companion      af000000-...-0003 Cal  deletion requested
--   af000000-...-0004 Dee  admin-deactivated    af000000-...-0005 Eve  administrator
--   af000000-...-0006 Fay  active, no pairing
-- Runs in one transaction that is rolled back: nothing is left behind, even on a failure.
-- Every check raises on failure. Local development only.

begin;
set local timezone to 'UTC';

delete from auth.users where id::text like 'af000000-0000-4000-8000-00000000000%';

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

create function pg_temp.u(p_n int) returns uuid language sql as $$
  select ('af000000-0000-4000-8000-00000000000' || p_n)::uuid;
$$;

create function pg_temp.erase(p_n int, p_phone text, p_operator text) returns text language sql as $$
  select coalesce(r->>'reason', 'erased notified=' || (r->>'notified'))
    from erase_account_on_request(pg_temp.u(p_n), p_phone, p_operator, now()) r;
$$;

create function pg_temp.log_count() returns int language sql as $$
  select count(*)::int from account_purge_log;
$$;

do $$
declare v_med uuid;
begin
  perform pg_temp.mk_user(pg_temp.u(1), '639170009901', 'Ada Erase15');
  perform pg_temp.mk_user(pg_temp.u(2), '639170009902', 'Ben Erase15');
  perform pg_temp.mk_user(pg_temp.u(3), '639170009903', 'Cal Erase15');
  perform pg_temp.mk_user(pg_temp.u(4), '639170009904', 'Dee Erase15');
  perform pg_temp.mk_user(pg_temp.u(5), '639170009905', 'Eve Erase15');
  perform pg_temp.mk_user(pg_temp.u(6), '639170009906', 'Fay Erase15');
  update account_status set state = 'deletion_requested', deletion_due_at = now() + interval '30 days'
   where account_id = pg_temp.u(3);
  update account_status set state = 'admin_deactivated' where account_id = pg_temp.u(4);
  insert into admins (account_id, note) values (pg_temp.u(5), 'erasure verification');
  with p as (
    insert into pairings (primary_user_id, companion_id, invited_phone, status, responded_at, active_since)
    values (pg_temp.u(1), pg_temp.u(2), '+639170009902', 'active', now() - interval '1 day', now() - interval '1 day')
    returning id, primary_user_id, companion_id)
  insert into pairing_signals (pairing_id, primary_user_id, companion_id)
  select id, primary_user_id, companion_id from p;
  perform pg_temp.act_as(pg_temp.u(1));
  v_med := (save_medicine(jsonb_build_object('name', 'X Test entry', 'dosage', '1 unit', 'form', 'tablet',
    'meal_requirement', 'none', 'priority', 'high',
    'regimen', '{"type":"daily","slots":[{"timing":{"kind":"fixed","time":"08:00"}}]}'::jsonb))
    ->> 'medication_id')::uuid;
  reset role;
  if not exists (select 1 from dose_events where medication_id = v_med) then
    insert into dose_events (medication_id, owner_id, scheduled_for, schedule_kind)
    values (v_med, pg_temp.u(1), now() - interval '1 hour', 'clock');
  end if;
end $$;

-- X1. Only the service role
do $$
declare
  fn text;
  v_cfg text[];
begin
  raise notice '--- X1 privileges ---';
  foreach fn in array array['find_account_for_erasure(text)',
      'erase_account_on_request(uuid,text,text,timestamptz)'] loop
    perform pg_temp.expect('X1 anon cannot run ' || fn, has_function_privilege('anon', fn, 'execute')::text, 'false');
    perform pg_temp.expect('X1 a signed-in account cannot run ' || fn,
      has_function_privilege('authenticated', fn, 'execute')::text, 'false');
    perform pg_temp.expect('X1 the service role can run ' || fn,
      has_function_privilege('service_role', fn, 'execute')::text, 'true');
  end loop;
  foreach fn in array array['erase_account_with_log(uuid,timestamptz,text,text)',
      'erase_account_internal(uuid,timestamptz,text)'] loop
    perform pg_temp.expect('X1 no role can run ' || fn, (has_function_privilege('service_role', fn, 'execute')
      or has_function_privilege('authenticated', fn, 'execute')
      or has_function_privilege('anon', fn, 'execute'))::text, 'false');
  end loop;
  for fn, v_cfg in
    select p.proname, p.proconfig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname in ('find_account_for_erasure', 'erase_account_on_request',
       'erase_account_with_log', 'erase_account_internal')
  loop
    perform pg_temp.expect('X1 ' || fn || ' pins its search_path',
      (v_cfg @> array['search_path=public, pg_temp'])::text, 'true');
  end loop;
  perform pg_temp.act_as(pg_temp.u(1));
  perform pg_temp.expect_error($q$select find_account_for_erasure('09170009902')$q$, '42501',
    'X1 a signed-in account cannot look anyone up');
  perform pg_temp.expect_error(format('select erase_account_on_request(%L, %L, %L)',
    pg_temp.u(2), '09170009902', 'me'), '42501', 'X1 a signed-in account cannot erase anyone');
  reset role;
end $$;

-- X2. Looking up by number
do $$
declare r jsonb;
begin
  raise notice '--- X2 look-up ---';
  foreach r in array array[find_account_for_erasure('09170009901'), find_account_for_erasure('+639170009901'),
      find_account_for_erasure('639170009901'), find_account_for_erasure(' 0917 000 9901 ')] loop
    perform pg_temp.expect('X2 found by any form of the number', r->>'account_id', pg_temp.u(1)::text);
  end loop;
  r := find_account_for_erasure('09170009901');
  perform pg_temp.expect('X2 the answer holds only the look-up fields',
    (select string_agg(k, ',' order by k) from jsonb_object_keys(r) k),
    'account_id,display_name,found,is_admin,live_pairings,phone_masked,state');
  perform pg_temp.expect('X2 name, masked number, state, pairings',
    concat_ws('|', r->>'display_name', r->>'phone_masked', r->>'state', r->>'live_pairings', r->>'is_admin'),
    'Ada Erase15|0917 *** 9901|active|1|false');
  perform pg_temp.expect('X2 an administrator is flagged',
    find_account_for_erasure('09170009905')->>'is_admin', 'true');
  perform pg_temp.expect('X2 an unknown number', find_account_for_erasure('09170009999')::text, '{"found": false}');
  perform pg_temp.expect_error($q$select find_account_for_erasure('not a number')$q$, 'MDV01', 'X2 an invalid number');
  perform pg_temp.expect_error($q$select find_account_for_erasure(null)$q$, 'MDV01', 'X2 no number');
end $$;

-- X3. Every refusal writes nothing
do $$
declare v_before int := pg_temp.log_count();
begin
  raise notice '--- X3 refusals ---';
  perform pg_temp.expect('X3 no operator', pg_temp.erase(1, '09170009901', null), 'operator_required');
  perform pg_temp.expect('X3 blank operator', pg_temp.erase(1, '09170009901', '   '), 'operator_required');
  perform pg_temp.expect('X3 operator over 80', pg_temp.erase(1, '09170009901', repeat('x', 81)), 'operator_required');
  perform pg_temp.expect('X3 unknown account', pg_temp.erase(9, '09170009901', 'J. Cruz'), 'gone');
  perform pg_temp.expect('X3 another person''s number', pg_temp.erase(1, '09170009906', 'J. Cruz'), 'phone_mismatch');
  perform pg_temp.expect('X3 an administrator', pg_temp.erase(5, '09170009905', 'J. Cruz'), 'admin');
  perform pg_temp.expect_error(format('select erase_account_on_request(%L, %L, %L)', pg_temp.u(1), 'abc', 'J. Cruz'),
    'MDV01', 'X3 an invalid number');
  perform pg_temp.expect('X3 nothing was erased',
    (select count(*)::text from auth.users where id::text like 'af000000-%'), '6');
  perform pg_temp.expect('X3 nothing was logged', pg_temp.log_count()::text, v_before::text);
end $$;

-- X4. Erasure in each state; the log names the operator and not the person
do $$
declare
  v_before int := pg_temp.log_count();
  l account_purge_log;
begin
  raise notice '--- X4 erasure ---';
  perform pg_temp.expect('X4 active account erased, companion told',
    pg_temp.erase(1, '+639170009901', '  J. Cruz  '), 'erased notified=1');
  perform pg_temp.expect('X4 the person is gone', (select count(*)::text from auth.users where id = pg_temp.u(1)), '0');
  perform pg_temp.expect('X4 with every record', concat_ws(',',
    (select count(*) from profiles where id = pg_temp.u(1)),
    (select count(*) from medications where owner_id = pg_temp.u(1)),
    (select count(*) from dose_events where owner_id = pg_temp.u(1)),
    (select count(*) from pairings where primary_user_id = pg_temp.u(1))), '0,0,0,0');
  perform pg_temp.expect('X4 the companion is told by name', (select payload->>'primary_name' from notices
     where recipient_id = pg_temp.u(2) and kind = 'primary_deleted'), 'Ada Erase15');
  select * into l from account_purge_log order by id desc limit 1;
  perform pg_temp.expect('X4 one log row with the operator, trimmed',
    concat_ws('|', pg_temp.log_count() - v_before, l.reason, l.operator, (l.purged_at = now())::text),
    '1|participant_request|J. Cruz|true');
  perform pg_temp.expect('X4 the log has no column for the person',
    (select string_agg(column_name::text, ',' order by column_name) from information_schema.columns
      where table_schema = 'public' and table_name = 'account_purge_log'), 'id,operator,purged_at,reason');
  perform pg_temp.expect('X4 a second erase answers gone', pg_temp.erase(1, '09170009901', 'J. Cruz'), 'gone');
  perform pg_temp.expect('X4 deletion requested: erased now', pg_temp.erase(3, '09170009903', 'J. Cruz'), 'erased notified=0');
  perform pg_temp.expect('X4 admin-deactivated: erased', pg_temp.erase(4, '09170009904', 'J. Cruz'), 'erased notified=0');
  perform pg_temp.expect('X4 a future time is not used',
    (select (erase_account_on_request(pg_temp.u(6), '09170009906', 'J. Cruz', now() + interval '1 day')->>'erased')
       || ' ' || (select (max(purged_at) = now())::text from account_purge_log)), 'true true');
  perform pg_temp.expect_error($q$insert into account_purge_log (purged_at, reason) values (now(), 'participant_request')$q$,
    '23514', 'X4 a participant request needs an operator');
  perform pg_temp.expect_error($q$insert into account_purge_log (purged_at, reason, operator) values (now(), 'deletion_request', 'x')$q$,
    '23514', 'X4 other reasons carry no operator');
  raise notice 'erasure verification passed';
end $$;

rollback;
