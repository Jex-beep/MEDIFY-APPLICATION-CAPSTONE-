-- Medify — account verification, part 1 (iteration 7: A1-A5)
--
-- My details, deactivation, the fresh password check for a deletion request, who is an
-- administrator, and that non-administrators can call none of the admin functions. Every check
-- raises on failure. Uses its own fixed users, deleted and recreated on each run (part 2 reuses
-- them):
--   cccccccc-...-0001 Kai  +639170009301  primary user; Lea is his companion
--   cccccccc-...-0002 Lea  +639170009302  Kai's companion
--   cccccccc-...-0003 Mo   +639170009303  primary user; Kai is his companion
--   cccccccc-...-0004 Ned  +639170009304  administrator
--   cccccccc-...-0005 Ola  +639170009305  a stranger
--   cccccccc-...-0006 Pia  +639170009306  the purge target (part 2)
--
-- A fresh re-authentication is simulated by inserting auth.sessions rows as postgres and setting
-- request.jwt.claims with sub, role, session_id and amr, exactly as PostgREST would.
--
-- Local development only: these scripts create and delete users and switch off the audit
-- log's guard for their own rows. They must never run against a hosted database.

set timezone to 'UTC';

-- The audit log is append-only (MDX01). Only this test's own rows are removed, by the table
-- owner, with the guard switched off inside this one transaction.
begin;
alter table admin_audit_log disable trigger admin_audit_log_no_change;
delete from admin_audit_log
 where admin_id::text like 'cccccccc-0000-4000-8000-00000000000%'
    or account_id::text like 'cccccccc-0000-4000-8000-00000000000%';
alter table admin_audit_log enable trigger admin_audit_log_no_change;
commit;

delete from auth.users where id::text like 'cccccccc-0000-4000-8000-00000000000%';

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

-- Claims as GoTrue issues them: a session id and one amr entry (method, unix seconds).
create function pg_temp.act_with(p_id uuid, p_session text, p_method text, p_at timestamptz)
returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', jsonb_strip_nulls(jsonb_build_object(
    'sub', p_id, 'role', 'authenticated', 'session_id', p_session,
    'amr', case when p_method is null then null else jsonb_build_array(jsonb_build_object(
      'method', p_method, 'timestamp', floor(extract(epoch from p_at))::bigint)) end))::text, true);
  perform set_config('role', 'authenticated', true);
end $$;

-- A GoTrue session row, created p_age ago. Run as postgres.
create function pg_temp.new_session(p_user uuid, p_age interval default interval '0')
returns text language sql as $$
  insert into auth.sessions (id, user_id, created_at, updated_at, aal)
  values (gen_random_uuid(), p_user, now() - p_age, now(), 'aal1')
  returning id::text;
$$;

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

create function pg_temp.expect(p_label text, p_got text, p_want text)
returns void language plpgsql as $$
begin
  if p_got is distinct from p_want then
    raise exception 'FAIL %: got % expected %', p_label, p_got, p_want;
  end if;
  raise notice 'PASS %', p_label;
end $$;

create function pg_temp.state_of(p_id uuid) returns text language sql as $$
  select state::text from account_status where account_id = p_id;
$$;

create function pg_temp.notices(p_to uuid, p_kind text, p_reason text default null)
returns int language sql as $$
  select count(*)::int from notices
   where recipient_id = p_to and kind::text = p_kind
     and (p_reason is null or payload ->> 'reason' = p_reason);
$$;

-- ---------------------------------------------------------------------------
-- Fixtures: Kai -> Lea (Lea is Kai's companion), Mo -> Kai (Kai is Mo's companion), Ned admin
-- ---------------------------------------------------------------------------
do $$
begin
  perform pg_temp.mk_user('cccccccc-0000-4000-8000-000000000001', '639170009301', 'Kai Acct7');
  perform pg_temp.mk_user('cccccccc-0000-4000-8000-000000000002', '639170009302', 'Lea Acct7');
  perform pg_temp.mk_user('cccccccc-0000-4000-8000-000000000003', '639170009303', 'Mo Acct7');
  perform pg_temp.mk_user('cccccccc-0000-4000-8000-000000000004', '639170009304', 'Ned Acct7');
  perform pg_temp.mk_user('cccccccc-0000-4000-8000-000000000005', '639170009305', 'Ola Acct7');
  perform pg_temp.mk_user('cccccccc-0000-4000-8000-000000000006', '639170009306', 'Pia Acct7');
  insert into admins (account_id, note) values ('cccccccc-0000-4000-8000-000000000004', 'verification');
  with p as (
    insert into pairings (primary_user_id, companion_id, invited_phone, status, responded_at, active_since)
    values ('cccccccc-0000-4000-8000-000000000001', 'cccccccc-0000-4000-8000-000000000002',
            '+639170009302', 'active', now() - interval '1 day', now() - interval '1 day'),
           ('cccccccc-0000-4000-8000-000000000003', 'cccccccc-0000-4000-8000-000000000001',
            '+639170009301', 'active', now() - interval '1 day', now() - interval '1 day')
    returning id, primary_user_id, companion_id)
  insert into pairing_signals (pairing_id, primary_user_id, companion_id)
  select id, primary_user_id, companion_id from p;
end $$;

-- ---------------------------------------------------------------------------
-- A1. My details: name, optional email; nothing else changes; no direct profile writes
-- ---------------------------------------------------------------------------
do $$
declare
  v_kai uuid := 'cccccccc-0000-4000-8000-000000000001';
  v_before profiles;
  v_after  profiles;
  r jsonb;
begin
  raise notice '--- A1 profile ---';
  select * into v_before from profiles where id = v_kai;
  perform pg_temp.act_as(v_kai);
  r := update_my_profile('  Kai Tan  ', '  KAI@Example.COM ');
  perform pg_temp.expect('A1 name trimmed', r ->> 'display_name', 'Kai Tan');
  perform pg_temp.expect('A1 email lowercased', r ->> 'email', 'kai@example.com');
  perform pg_temp.expect_error('select update_my_profile('''', null)', 'MDV01', 'A1 empty name');
  perform pg_temp.expect_error(format('select update_my_profile(%L, null)', repeat('a', 81)), 'MDV01', 'A1 81 characters');
  perform pg_temp.expect('A1 80 characters', length(update_my_profile(repeat('a', 80), null) ->> 'display_name')::text, '80');
  perform pg_temp.expect_error('select update_my_profile(''Kai'', ''x@y'')', 'MDV01', 'A1 email x@y');
  perform pg_temp.expect_error('select update_my_profile(''Kai'', ''a b@c.de'')', 'MDV01', 'A1 email with a space');
  r := update_my_profile('Kai Acct7', '   ');
  perform pg_temp.expect('A1 empty email is null', coalesce(r ->> 'email', 'null'), 'null');
  perform pg_temp.expect_no_write(format('update profiles set display_name = %L where id = %L', 'X', v_kai),
    'A1 direct name update');
  perform pg_temp.expect_no_write(format('update profiles set email = %L where id = %L', 'x@y.z', v_kai),
    'A1 direct email update');
  reset role;
  select * into v_after from profiles where id = v_kai;
  if v_after.contact_number is distinct from v_before.contact_number
     or v_after.timezone is distinct from v_before.timezone
     or v_after.display_name <> 'Kai Acct7' or v_after.email is not null then
    raise exception 'FAIL A1: profile is %', row_to_json(v_after);
  end if;
  raise notice 'PASS A1 contact_number and timezone unchanged';
end $$;

-- ---------------------------------------------------------------------------
-- A2. Deactivate (FR-05) with the FR-06 notices from the it-4 trigger
-- ---------------------------------------------------------------------------
do $$
declare
  v_kai  uuid := 'cccccccc-0000-4000-8000-000000000001';
  v_lea  uuid := 'cccccccc-0000-4000-8000-000000000002';
  v_pair uuid;
  r account_status;
begin
  raise notice '--- A2 deactivate ---';
  select id into v_pair from pairings where primary_user_id = v_kai and companion_id = v_lea;
  perform pg_temp.act_as(v_kai);
  r := deactivate_my_account();
  perform pg_temp.expect('A2 active -> deactivated', r.state::text, 'deactivated');
  reset role;
  perform pg_temp.expect('A2 Lea told (deactivated)', pg_temp.notices(v_lea, 'primary_suspended', 'deactivated')::text, '1');

  perform pg_temp.act_as(v_lea);
  perform pg_temp.expect_error(format('select record_summary(current_date - 7, current_date, %L)', v_pair),
    'MDP01', 'A2 Lea can no longer read Kai''s record');

  perform pg_temp.act_as(v_kai);
  perform pg_temp.expect('A2 idempotent', (deactivate_my_account()).state::text, 'deactivated');
  reset role;
  perform pg_temp.expect('A2 no second notice', pg_temp.notices(v_lea, 'primary_suspended')::text, '1');

  update account_status set state = 'deletion_requested', deletion_due_at = now() + interval '30 days'
   where account_id = v_kai;
  perform pg_temp.act_as(v_kai);
  perform pg_temp.expect_error('select deactivate_my_account()', 'MDA03', 'A2 deletion requested');
  reset role;
  update account_status set state = 'deactivated', deletion_due_at = null where account_id = v_kai;

  perform pg_temp.act_as('cccccccc-0000-4000-8000-000000000004');
  perform pg_temp.expect_error('select deactivate_my_account()', 'MDA04', 'A2 an administrator');

  perform pg_temp.act_as(v_kai);
  perform pg_temp.expect('A2 reactivate', (reactivate_my_account()).state::text, 'active');
  reset role;
  perform pg_temp.expect('A2 Lea told (resumed)', pg_temp.notices(v_lea, 'primary_resumed')::text, '1');
end $$;

-- ---------------------------------------------------------------------------
-- A3. request_my_deletion needs a fresh password sign-in (D3)
-- ---------------------------------------------------------------------------
do $$
declare
  v_kai   uuid := 'cccccccc-0000-4000-8000-000000000001';
  v_lea   uuid := 'cccccccc-0000-4000-8000-000000000002';
  v_fresh text := pg_temp.new_session(v_kai);
  v_old   text := pg_temp.new_session(v_kai, interval '10 minutes');
  v_ola   text := pg_temp.new_session('cccccccc-0000-4000-8000-000000000005');
  v_due   timestamptz;
  r account_status;
begin
  raise notice '--- A3 fresh re-auth ---';
  perform pg_temp.act_with(v_kai, null, 'password', now());
  perform pg_temp.expect_error('select request_my_deletion()', 'MDA05', 'A3 no session_id');
  perform pg_temp.act_with(v_kai, 'not-a-uuid', 'password', now());
  perform pg_temp.expect_error('select request_my_deletion()', 'MDA05', 'A3 non-uuid session_id');
  perform pg_temp.act_with(v_kai, v_old, 'password', now());
  perform pg_temp.expect_error('select request_my_deletion()', 'MDA05', 'A3 session created 10 min ago');
  perform pg_temp.act_with(v_kai, v_ola, 'password', now());
  perform pg_temp.expect_error('select request_my_deletion()', 'MDA05', 'A3 Ola''s session');
  perform pg_temp.act_with(v_kai, v_fresh, 'otp', now());
  perform pg_temp.expect_error('select request_my_deletion()', 'MDA05', 'A3 amr otp');
  perform pg_temp.act_with(v_kai, v_fresh, 'password', now() - interval '10 minutes');
  perform pg_temp.expect_error('select request_my_deletion()', 'MDA05', 'A3 an old password timestamp');
  perform pg_temp.act_with(v_kai, v_fresh, null, now());
  perform pg_temp.expect_error('select request_my_deletion()', 'MDA05', 'A3 no amr');

  perform pg_temp.act_with(v_kai, v_fresh, 'password', now());
  r := request_my_deletion();
  reset role;
  perform pg_temp.expect('A3 fresh password session', r.state::text, 'deletion_requested');
  if abs(extract(epoch from r.deletion_due_at - (now() + interval '30 days'))) > 1 then
    raise exception 'FAIL A3: due % is not now + 30 days', r.deletion_due_at;
  end if;
  raise notice 'PASS A3 due in 30 days';
  perform pg_temp.expect('A3 every Kai session ended',
    (select count(*) from auth.sessions where user_id = v_kai)::text, '0');
  perform pg_temp.expect('A3 Lea told (deletion_requested)',
    pg_temp.notices(v_lea, 'primary_suspended', 'deletion_requested')::text, '1');
  v_due := r.deletion_due_at;

  -- A repeat keeps the same due date.
  update account_status set deletion_due_at = deletion_due_at - interval '1 day' where account_id = v_kai;
  v_due := v_due - interval '1 day';
  v_fresh := pg_temp.new_session(v_kai);
  perform pg_temp.act_with(v_kai, v_fresh, 'password', now());
  r := request_my_deletion();
  reset role;
  perform pg_temp.expect('A3 a repeat keeps the due date', r.deletion_due_at::text, v_due::text);
end $$;

do $$
declare
  v_kai   uuid := 'cccccccc-0000-4000-8000-000000000001';
  v_fresh text;
  r account_status;
begin
  perform pg_temp.act_as(v_kai);
  r := cancel_my_deletion();
  perform pg_temp.expect('A3 cancel_my_deletion', r.state::text || '/' || coalesce(r.deletion_due_at::text, 'null'), 'active/null');
  perform deactivate_my_account();
  reset role;
  v_fresh := pg_temp.new_session(v_kai);
  perform pg_temp.act_with(v_kai, v_fresh, 'password', now());
  perform pg_temp.expect('A3 from deactivated', (request_my_deletion()).state::text, 'deletion_requested');
  perform pg_temp.act_as(v_kai);
  perform pg_temp.expect('A3 cancel again', (cancel_my_deletion()).state::text, 'active');
  reset role;
end $$;

-- ---------------------------------------------------------------------------
-- A4. Who is an administrator; grants
-- ---------------------------------------------------------------------------
do $$
declare
  v_ned uuid := 'cccccccc-0000-4000-8000-000000000004';
  v_ola uuid := 'cccccccc-0000-4000-8000-000000000005';
  fn text;
begin
  raise notice '--- A4 admin identity ---';
  perform pg_temp.act_as(v_ola);
  perform pg_temp.expect_error(format('insert into admins (account_id) values (%L)', v_ola), '42501', 'A4 Ola promotes herself');
  perform pg_temp.expect_error(format('update admins set note = %L', 'x'), '42501', 'A4 Ola updates admins');
  perform pg_temp.expect_error(format('delete from admins where account_id = %L', v_ned), '42501', 'A4 Ola deletes an admin');
  perform pg_temp.expect('A4 Ola reads admins', (select count(*) from admins)::text, '0');
  perform pg_temp.act_as(v_ned);
  perform pg_temp.expect('A4 Ned reads his own row', (select count(*) from admins)::text, '1');
  perform pg_temp.expect_error(format('delete from admins where account_id = %L', v_ned), '42501', 'A4 Ned removes himself');
  reset role;

  foreach fn in array array[
    'update_my_profile(text, text)', 'deactivate_my_account()', 'request_my_deletion()',
    'has_fresh_password_auth(interval)', 'is_admin(uuid)', 'mask_ph_phone(text)', 'admin_require()',
    'admin_account_json(uuid, text)', 'admin_list_accounts(text, text, date, int, int)',
    'admin_set_account_state(uuid, text)', 'admin_audit_log(date, date, uuid, text, int, int)',
    'find_due_account_purges(timestamptz, int)', 'purge_account(uuid, timestamptz)'] loop
    if has_function_privilege('anon', fn, 'execute') then
      raise exception 'FAIL A4: anon can execute %', fn;
    end if;
  end loop;
  raise notice 'PASS A4 anon can execute none of the new functions';

  foreach fn in array array[
    'is_admin(uuid)', 'mask_ph_phone(text)', 'has_fresh_password_auth(interval)', 'admin_require()',
    'admin_account_json(uuid, text)', 'find_due_account_purges(timestamptz, int)',
    'purge_account(uuid, timestamptz)'] loop
    if has_function_privilege('authenticated', fn, 'execute') then
      raise exception 'FAIL A4: authenticated can execute %', fn;
    end if;
  end loop;
  raise notice 'PASS A4 internal helpers and the purge are not callable by authenticated';
  if not has_function_privilege('service_role', 'purge_account(uuid, timestamptz)', 'execute')
     or not has_function_privilege('service_role', 'find_due_account_purges(timestamptz, int)', 'execute') then
    raise exception 'FAIL A4: service_role cannot run the purge';
  end if;
  raise notice 'PASS A4 the service role runs the purge';
end $$;

-- ---------------------------------------------------------------------------
-- A5. A non-administrator can call none of the admin RPCs (NFR-17)
-- ---------------------------------------------------------------------------
do $$
declare
  n int;
begin
  raise notice '--- A5 non-admin ---';
  perform pg_temp.act_as('cccccccc-0000-4000-8000-000000000005');
  perform pg_temp.expect_error('select admin_list_accounts(null, null, null, 25, 0)', '42501', 'A5 list');
  perform pg_temp.expect_error('select admin_set_account_state(''cccccccc-0000-4000-8000-000000000001'', ''deactivate'')',
    '42501', 'A5 set state');
  perform pg_temp.expect_error('select admin_audit_log(current_date - 7, current_date, null, null, 25, 0)', '42501', 'A5 audit');
  begin
    select count(*) into n from admin_audit_log;
    if n <> 0 then
      raise exception 'FAIL A5: Ola reads % audit row(s)', n;
    end if;
    raise notice 'PASS A5 audit table (0 rows)';
  exception when insufficient_privilege then
    raise notice 'PASS A5 audit table (refused)';
  end;
  reset role;
  -- A deactivated administrator is not an administrator.
  update account_status set state = 'deactivated' where account_id = 'cccccccc-0000-4000-8000-000000000004';
  perform pg_temp.act_as('cccccccc-0000-4000-8000-000000000004');
  perform pg_temp.expect_error('select admin_list_accounts(null, null, null, 25, 0)', '42501', 'A5 a deactivated admin');
  reset role;
  update account_status set state = 'active' where account_id = 'cccccccc-0000-4000-8000-000000000004';
  raise notice '--- account verification part 1 passed ---';
end $$;
