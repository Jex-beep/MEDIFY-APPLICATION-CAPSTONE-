-- Medify — account verification, part 2 (iteration 7: A6-A10)
--
-- The administrator's account list, setting a state (ban, sessions, audit), the audit log and
-- its immutability, what an administrator can NOT see (NFR-17), and the deletion purge (FR-05,
-- FR-06). Runs after account_verification_1.sql and uses its users (Kai, Lea, Mo, Ned admin,
-- Ola, Pia). Every check raises on failure.
--
-- Local development only: these scripts create and delete users and switch off the audit
-- log's guard for their own rows. They must never run against a hosted database.

set timezone to 'UTC';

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

create function pg_temp.expect(p_label text, p_got text, p_want text)
returns void language plpgsql as $$
begin
  if p_got is distinct from p_want then
    raise exception 'FAIL %: got % expected %', p_label, p_got, p_want;
  end if;
  raise notice 'PASS %', p_label;
end $$;

-- The list as Ned, searching this test's users only ("acct7").
create function pg_temp.list(p_state text default null, p_from date default null,
                             p_limit int default 25, p_offset int default 0, p_search text default 'acct7')
returns jsonb language sql as $$
  select admin_list_accounts(p_search, p_state, p_from, p_limit, p_offset);
$$;

create function pg_temp.audit(p_action text default null, p_admin uuid default 'cccccccc-0000-4000-8000-000000000004')
returns jsonb language sql as $$
  select admin_audit_log(current_date - 2, current_date + 2, p_admin, p_action, 100, 0);
$$;

create function pg_temp.audit_rows() returns int language sql as $$
  select count(*)::int from admin_audit_log where admin_id = 'cccccccc-0000-4000-8000-000000000004';
$$;

-- ---------------------------------------------------------------------------
-- A6. The account list: masked numbers only, exact keys, filters, paging, validation
-- ---------------------------------------------------------------------------
do $$
declare
  v_kai uuid := 'cccccccc-0000-4000-8000-000000000001';
  v_ned uuid := 'cccccccc-0000-4000-8000-000000000004';
  r     jsonb;
  v_row jsonb;
begin
  raise notice '--- A6 list ---';
  perform pg_temp.act_as(v_ned);
  r := pg_temp.list();
  perform pg_temp.expect('A6 five non-admin test accounts', r ->> 'total', '5');
  if exists (select 1 from jsonb_array_elements(admin_list_accounts(null, null, null, 100, 0) -> 'rows') e
              where (e ->> 'id')::uuid in (select account_id from admins)) then
    raise exception 'FAIL A6: an administrator is listed';
  end if;
  raise notice 'PASS A6 administrators are not listed';
  select e into v_row from jsonb_array_elements(r -> 'rows') e where e ->> 'id' = v_kai::text;
  perform pg_temp.expect('A6 Kai''s masked number', v_row ->> 'phone_masked', '0917 *** 9301');
  if position('639170009301' in r::text) > 0 or position('09170009301' in r::text) > 0
     or position('0009301' in r::text) > 0 then
    raise exception 'FAIL A6: the full number appears in the list';
  end if;
  raise notice 'PASS A6 no full number anywhere in the JSON';
  perform pg_temp.expect('A6 exact key set',
    (select string_agg(k, ',' order by k) from jsonb_object_keys(v_row) k),
    'deletion_due_on,display_name,id,phone_masked,registered_on,state');
  perform pg_temp.expect('A6 a literal % matches nothing', pg_temp.list(p_search => '%') ->> 'total', '0');
  perform pg_temp.expect('A6 a literal _ matches nothing', pg_temp.list(p_search => 'kai_acct7') ->> 'total', '0');
  perform pg_temp.expect('A6 search is case-insensitive', pg_temp.list(p_search => 'KAI ACCT7') ->> 'total', '1');
  reset role;

  update account_status set state = 'deactivated' where account_id = 'cccccccc-0000-4000-8000-000000000003';
  update profiles set created_at = now() - interval '400 days' where id = 'cccccccc-0000-4000-8000-000000000005';
  update profiles set created_at = '2026-03-01 17:30+00' where id = v_kai;
  perform pg_temp.act_as(v_ned);
  r := pg_temp.list('deactivated');
  perform pg_temp.expect('A6 state filter', (r ->> 'total') || ' ' || (r -> 'rows' -> 0 ->> 'display_name'), '1 Mo Acct7');
  perform pg_temp.expect('A6 registered_from', pg_temp.list(p_from => current_date - 30) ->> 'total', '3');
  r := pg_temp.list(p_limit => 2);
  perform pg_temp.expect('A6 paging: first page', jsonb_array_length(r -> 'rows') || ' of ' || (r ->> 'total'), '2 of 5');
  perform pg_temp.expect('A6 paging: last page', jsonb_array_length(pg_temp.list(p_limit => 2, p_offset => 4) -> 'rows')::text, '1');
  perform pg_temp.expect('A6 sorted newest first: Ola last',
    pg_temp.list(p_limit => 1, p_offset => 4) -> 'rows' -> 0 ->> 'display_name', 'Ola Acct7');
  -- Kai registered at 17:30 UTC on 1 Mar 2026: 2 Mar in Manila (the admin's zone), session in UTC.
  select e into v_row from jsonb_array_elements(pg_temp.list() -> 'rows') e where e ->> 'id' = v_kai::text;
  perform pg_temp.expect('A6 registered_on in the admin''s timezone', v_row ->> 'registered_on', '2026-03-02');
  perform pg_temp.expect_error('select pg_temp.list(''x'')', 'MDV01', 'A6 unknown state');
  perform pg_temp.expect_error('select pg_temp.list(p_limit => 0)', 'MDV01', 'A6 limit 0');
  perform pg_temp.expect_error('select pg_temp.list(p_limit => 101)', 'MDV01', 'A6 limit 101');
  perform pg_temp.expect_error('select pg_temp.list(p_offset => -1)', 'MDV01', 'A6 offset -1');
  perform pg_temp.expect_error('select pg_temp.list(p_offset => 10001)', 'MDV01', 'A6 offset 10001');
  perform pg_temp.expect_error(format('select pg_temp.list(p_search => %L)', repeat('a', 61)), 'MDV01', 'A6 search of 61');
  reset role;
  update account_status set state = 'active' where account_id = 'cccccccc-0000-4000-8000-000000000003';
end $$;

-- ---------------------------------------------------------------------------
-- A7. Setting a state: ban, sessions, audit row, FR-06 notice; what is refused
-- ---------------------------------------------------------------------------
do $$
declare
  v_kai uuid := 'cccccccc-0000-4000-8000-000000000001';
  v_ned uuid := 'cccccccc-0000-4000-8000-000000000004';
  r jsonb;
begin
  raise notice '--- A7 set state ---';
  insert into auth.sessions (id, user_id, created_at, updated_at, aal)
  values (gen_random_uuid(), v_kai, now(), now(), 'aal1');
  perform pg_temp.act_as(v_ned);
  r := admin_set_account_state(v_kai, 'deactivate');
  reset role;
  perform pg_temp.expect('A7 deactivate returns the row', r ->> 'state', 'admin_deactivated');
  perform pg_temp.expect('A7 state', (select state::text from account_status where account_id = v_kai), 'admin_deactivated');
  perform pg_temp.expect('A7 banned for 100 years',
    ((select banned_until from auth.users where id = v_kai) > now() + interval '99 years')::text, 'true');
  perform pg_temp.expect('A7 sessions ended', (select count(*) from auth.sessions where user_id = v_kai)::text, '0');
  perform pg_temp.expect('A7 one audit row', (select count(*) from admin_audit_log
    where admin_id = v_ned and action = 'deactivate_account' and account_id = v_kai)::text, '1');
  perform pg_temp.expect('A7 Lea told (admin_deactivated)', (select count(*) from notices
    where recipient_id = 'cccccccc-0000-4000-8000-000000000002' and kind = 'primary_suspended'
      and payload ->> 'reason' = 'admin_deactivated')::text, '1');
  perform pg_temp.act_as(v_kai);
  perform pg_temp.expect_error('select reactivate_my_account()', 'MDA01', 'A7 Kai cannot reactivate himself');
  reset role;
end $$;

-- A separate transaction, so the two audit rows have different times.
do $$
declare
  v_kai uuid := 'cccccccc-0000-4000-8000-000000000001';
  v_ned uuid := 'cccccccc-0000-4000-8000-000000000004';
  v_rows int;
begin
  perform pg_temp.act_as(v_ned);
  perform pg_temp.expect('A7 reactivate', admin_set_account_state(v_kai, 'reactivate') ->> 'state', 'active');
  reset role;
  perform pg_temp.expect('A7 ban lifted', (select coalesce(banned_until::text, 'null') from auth.users where id = v_kai), 'null');
  perform pg_temp.expect('A7 second audit row', pg_temp.audit_rows()::text, '2');

  v_rows := pg_temp.audit_rows();
  perform pg_temp.act_as('cccccccc-0000-4000-8000-000000000003');
  perform deactivate_my_account();
  perform pg_temp.act_as(v_ned);
  perform pg_temp.expect_error('select admin_set_account_state(''cccccccc-0000-4000-8000-000000000003'', ''reactivate'')',
    'MDA03', 'A7 reactivate a self-deactivated account');
  reset role;
  update account_status set state = 'deletion_requested', deletion_due_at = now() + interval '4 days'
   where account_id = 'cccccccc-0000-4000-8000-000000000005';
  perform pg_temp.act_as(v_ned);
  perform pg_temp.expect_error('select admin_set_account_state(''cccccccc-0000-4000-8000-000000000005'', ''reactivate'')',
    'MDA03', 'A7 reactivate a deletion request');
  perform pg_temp.expect_error('select admin_set_account_state(''cccccccc-0000-4000-8000-000000000005'', ''deactivate'')',
    'MDA03', 'A7 deactivate a deletion request');
  perform pg_temp.expect_error(format('select admin_set_account_state(%L, ''deactivate'')', v_ned), 'MDA06', 'A7 himself');
  reset role;
  insert into admins (account_id, note) values ('cccccccc-0000-4000-8000-000000000006', 'verification');
  perform pg_temp.act_as(v_ned);
  perform pg_temp.expect_error('select admin_set_account_state(''cccccccc-0000-4000-8000-000000000006'', ''deactivate'')',
    'MDA06', 'A7 another administrator');
  perform pg_temp.expect_error('select admin_set_account_state(''cccccccc-0000-4000-8000-0000000000ff'', ''deactivate'')',
    'MDO01', 'A7 an unknown account');
  perform pg_temp.expect_error(format('select admin_set_account_state(%L, ''x'')', v_kai), 'MDV01', 'A7 action x');
  reset role;
  delete from admins where account_id = 'cccccccc-0000-4000-8000-000000000006';
  perform pg_temp.expect('A7 failed calls write no audit row', pg_temp.audit_rows()::text, v_rows::text);
  update account_status set state = 'active', deletion_due_at = null
   where account_id in ('cccccccc-0000-4000-8000-000000000003', 'cccccccc-0000-4000-8000-000000000005');
end $$;

-- ---------------------------------------------------------------------------
-- A8. The audit log: newest first, local times, names, filters; append-only
-- ---------------------------------------------------------------------------
do $$
declare
  v_ned uuid := 'cccccccc-0000-4000-8000-000000000004';
  v_latest text := (select to_char(max(created_at) at time zone 'Asia/Manila', 'YYYY-MM-DD"T"HH24:MI')
                      from admin_audit_log where admin_id = 'cccccccc-0000-4000-8000-000000000004');
  r jsonb;
begin
  raise notice '--- A8 audit ---';
  perform pg_temp.act_as(v_ned);
  r := pg_temp.audit();
  perform pg_temp.expect('A8 two rows', r ->> 'total', '2');
  perform pg_temp.expect('A8 newest first',
    (r -> 'rows' -> 0 ->> 'action') || ',' || (r -> 'rows' -> 1 ->> 'action'), 'reactivate_account,deactivate_account');
  perform pg_temp.expect('A8 names', (r -> 'rows' -> 0 ->> 'admin_name') || ' / ' || (r -> 'rows' -> 0 ->> 'account_name'),
    'Ned Acct7 / Kai Acct7');
  perform pg_temp.expect('A8 at_local in Manila', r -> 'rows' -> 0 ->> 'at_local', v_latest);
  perform pg_temp.expect('A8 action filter', pg_temp.audit('deactivate_account') ->> 'total', '1');
  perform pg_temp.expect('A8 admin filter', pg_temp.audit(null, 'cccccccc-0000-4000-8000-000000000005') ->> 'total', '0');
  if not (r -> 'admins') @> jsonb_build_array(jsonb_build_object('id', v_ned, 'name', 'Ned Acct7')) then
    raise exception 'FAIL A8: Ned is not in the administrators list';
  end if;
  raise notice 'PASS A8 administrators list';
  perform pg_temp.expect_error('select admin_audit_log(''2025-01-01'', ''2026-01-02'', null, null, 25, 0)', 'MDV01', 'A8 367 days');
  perform pg_temp.expect_error('select admin_audit_log(current_date, current_date - 1, null, null, 25, 0)', 'MDV01', 'A8 from after to');
  perform pg_temp.expect_error('select admin_audit_log(current_date, current_date, null, ''x'', 25, 0)', 'MDV01', 'A8 action x');
  reset role;
  perform pg_temp.expect_error(format('update admin_audit_log set action = ''reactivate_account'' where admin_id = %L', v_ned),
    'MDX01', 'A8 update as postgres');
  perform pg_temp.expect_error(format('delete from admin_audit_log where admin_id = %L', v_ned), 'MDX01', 'A8 delete as postgres');
  perform pg_temp.expect_error('truncate admin_audit_log', 'MDX01', 'A8 truncate as postgres');
end $$;

-- ---------------------------------------------------------------------------
-- A9. An administrator sees no health data (NFR-17)
-- ---------------------------------------------------------------------------
do $$
declare
  v_kai  uuid := 'cccccccc-0000-4000-8000-000000000001';
  v_med  uuid;
  v_pair uuid;
  n int;
begin
  raise notice '--- A9 admin privacy ---';
  insert into medications (owner_id, name, dosage, form, regimen_type, priority, meal_requirement,
                           starts_on, regimen_effective_from)
  values (v_kai, 'A9 Metformin', '500 mg', 'tablet', 'daily', 'high', 'none', current_date - 5, now() - interval '5 days')
  returning id into v_med;
  insert into dose_events (medication_id, owner_id, scheduled_for, schedule_kind, status)
  values (v_med, '00000000-0000-0000-0000-000000000000', now() - interval '1 hour', 'clock', 'missed');
  select id into v_pair from pairings where primary_user_id = v_kai and companion_id = 'cccccccc-0000-4000-8000-000000000002';

  perform pg_temp.act_as('cccccccc-0000-4000-8000-000000000004');
  select (select count(*) from medications where owner_id = v_kai)
       + (select count(*) from dose_events where owner_id = v_kai)
       + (select count(*) from inventory where medication_id = v_med)
       + (select count(*) from inventory_transactions where medication_id = v_med)
       + (select count(*) from v_day_doses where owner_id = v_kai)
       + (select count(*) from notices where recipient_id = v_kai)
       + (select count(*) from pairings where primary_user_id = v_kai or companion_id = v_kai)
       + (select count(*) from alerts where primary_user_id = v_kai)
    into n;
  perform pg_temp.expect('A9 Ned reads none of Kai''s health rows', n::text, '0');
  perform pg_temp.expect('A9 record_summary(null) is Ned''s own (empty)',
    (record_summary(current_date - 7, current_date, null) -> 'by_medicine')::text, '[]');
  perform pg_temp.expect_error(format('select record_summary(current_date - 7, current_date, %L)', v_pair),
    'MDP01', 'A9 record_summary with Kai''s pairing');
  reset role;
end $$;

-- ---------------------------------------------------------------------------
-- A10. The purge (D7). Lock order: account_status -> medications -> pairings -> the cascade.
-- ---------------------------------------------------------------------------
do $$
declare
  v_pia  uuid := 'cccccccc-0000-4000-8000-000000000006';
  v_lea  uuid := 'cccccccc-0000-4000-8000-000000000002';
  v_mo   uuid := 'cccccccc-0000-4000-8000-000000000003';
  v_ned  uuid := 'cccccccc-0000-4000-8000-000000000004';
  v_med  uuid;
  v_dose uuid;
  v_pair uuid;
begin
  raise notice '--- A10 purge fixture ---';
  insert into medications (owner_id, name, dosage, form, regimen_type, priority, meal_requirement,
                           starts_on, regimen_effective_from)
  values (v_pia, 'A10 Amlodipine', '5 mg', 'tablet', 'daily', 'high', 'none', current_date - 5, now() - interval '5 days')
  returning id into v_med;
  insert into dose_events (medication_id, owner_id, scheduled_for, schedule_kind, status)
  values (v_med, '00000000-0000-0000-0000-000000000000', now() - interval '2 hours', 'clock', 'missed')
  returning id into v_dose;
  update inventory set remaining_units = 10 where medication_id = v_med;
  insert into inventory_transactions (medication_id, delta, reason) values (v_med, 10, 'refill');
  insert into devices (account_id, fcm_token, platform) values (v_pia, 'a10-token', 'android');
  insert into account_sync (account_id, last_synced_at) values (v_pia, now());
  -- Mo may have one live companion: Pia replaces Kai.
  update pairings set status = 'revoked', revoked_at = now()
   where primary_user_id = v_mo and status in ('active', 'paused');
  with p as (
    insert into pairings (primary_user_id, companion_id, invited_phone, status, responded_at, active_since)
    values (v_pia, v_lea, '+639170009302', 'active', now() - interval '1 day', now() - interval '1 day'),
           (v_mo, v_pia, '+639170009306', 'paused', now() - interval '1 day', now() - interval '1 day')
    returning id, primary_user_id, companion_id)
  insert into pairing_signals (pairing_id, primary_user_id, companion_id)
  select id, primary_user_id, companion_id from p;
  select id into v_pair from pairings where primary_user_id = v_pia;
  insert into alerts (dose_event_id, pairing_id, primary_user_id, stage, delivery_status)
  values (v_dose, v_pair, v_pia, 1, 'sent');
  insert into notices (recipient_id, kind, pairing_id, payload)
  values (v_pia, 'companion_left', null, '{"companion_name":"X"}');

  perform pg_temp.act_as(v_ned);
  perform admin_set_account_state(v_pia, 'deactivate');
  reset role;
end $$;

do $$
declare
  v_pia uuid := 'cccccccc-0000-4000-8000-000000000006';
begin
  perform pg_temp.act_as('cccccccc-0000-4000-8000-000000000004');
  perform admin_set_account_state(v_pia, 'reactivate');
  reset role;
  update account_status set state = 'deletion_requested', deletion_due_at = now() - interval '1 minute'
   where account_id = v_pia;
  -- Ola is "Lito-like": set for deletion, but not due for 4 days.
  update account_status set state = 'deletion_requested', deletion_due_at = now() + interval '4 days'
   where account_id = 'cccccccc-0000-4000-8000-000000000005';
end $$;

do $$
declare
  v_pia   uuid := 'cccccccc-0000-4000-8000-000000000006';
  v_ola   uuid := 'cccccccc-0000-4000-8000-000000000005';
  v_due   uuid[];
  v_log   bigint := (select count(*) from account_purge_log);
  r       jsonb;
  c       record;
  n       bigint;
begin
  raise notice '--- A10 purge ---';
  select array_agg(x) into v_due from find_due_account_purges() x;
  if not (v_pia = any (v_due)) or v_ola = any (v_due)
     or exists (select 1 from unnest(v_due) x where x::text like 'cccccccc-%' and x <> v_pia) then
    raise exception 'FAIL A10: due purges are %', v_due;
  end if;
  raise notice 'PASS A10 only Pia is due among the test accounts';
  perform pg_temp.expect_error('select find_due_account_purges(now(), 0)', 'MDV01', 'A10 limit 0');

  r := purge_account(v_pia);
  perform pg_temp.expect('A10 purged', r::text, '{"purged": true, "notified": 2}');

  -- Every FK column that references profiles(id) or auth.users(id) is empty for Pia.
  for c in
    select con.conrelid::regclass as tbl, a.attname as col, con.confdeltype
      from pg_constraint con
      join pg_attribute a on a.attrelid = con.conrelid and a.attnum = con.conkey[1]
     where con.contype = 'f' and con.confrelid in ('public.profiles'::regclass, 'auth.users'::regclass)
  loop
    if c.confdeltype not in ('c', 'n') then
      raise exception 'FAIL A10: %.% neither cascades nor sets null', c.tbl, c.col;
    end if;
    execute format('select count(*) from %s where %I = %L', c.tbl, c.col, v_pia) into n;
    if n <> 0 then
      raise exception 'FAIL A10: % row(s) of Pia left in %.%', n, c.tbl, c.col;
    end if;
  end loop;
  perform pg_temp.expect('A10 no dose history left',
    (select count(*) from dose_status_history where owner_id = v_pia)::text, '0');
  raise notice 'PASS A10 nothing of Pia is left behind';

  perform pg_temp.expect('A10 Lea told (pairing null)', (select count(*) from notices
    where recipient_id = 'cccccccc-0000-4000-8000-000000000002' and kind = 'primary_deleted'
      and pairing_id is null and payload ->> 'primary_name' = 'Pia Acct7')::text, '1');
  perform pg_temp.expect('A10 Mo told (pairing null)', (select count(*) from notices
    where recipient_id = 'cccccccc-0000-4000-8000-000000000003' and kind = 'companion_deleted'
      and pairing_id is null and payload ->> 'companion_name' = 'Pia Acct7')::text, '1');
  perform pg_temp.expect('A10 purge log +1', ((select count(*) from account_purge_log) - v_log)::text, '1');

  perform pg_temp.expect('A10 second call', purge_account(v_pia) ->> 'reason', 'gone');
  perform pg_temp.expect('A10 not due', purge_account(v_ola) ->> 'reason', 'not_due');
  perform pg_temp.expect('A10 a far-future p_now is clamped', purge_account(v_ola, now() + interval '10 days') ->> 'reason', 'not_due');
  perform pg_temp.expect('A10 Ola still here', (select state::text from account_status where account_id = v_ola), 'deletion_requested');

  -- An administrator past a deletion date is never listed or purged (it-7 review).
  update account_status set state = 'deletion_requested', deletion_due_at = now() - interval '1 day'
   where account_id = 'cccccccc-0000-4000-8000-000000000004';
  if exists (select 1 from find_due_account_purges(now(), 100) x where x = 'cccccccc-0000-4000-8000-000000000004') then
    raise exception 'FAIL A10: an administrator is listed as due';
  end if;
  raise notice 'PASS A10 an administrator is not listed as due';
  perform pg_temp.expect('A10 an administrator is not purged',
    purge_account('cccccccc-0000-4000-8000-000000000004') ->> 'reason', 'admin');
  perform pg_temp.expect('A10 the administrator is still here',
    (select count(*) from auth.users where id = 'cccccccc-0000-4000-8000-000000000004')::text, '1');
  update account_status set state = 'active', deletion_due_at = null
   where account_id = 'cccccccc-0000-4000-8000-000000000004';

  perform pg_temp.expect('A10 audit rows about Pia remain',
    (select count(*) from admin_audit_log where account_id = v_pia)::text, '2');
  perform pg_temp.act_as('cccccccc-0000-4000-8000-000000000004');
  perform pg_temp.expect('A10 Pia shows with no name', (
    select count(*) from jsonb_array_elements(pg_temp.audit() -> 'rows') e
     where e -> 'account_name' = 'null'::jsonb)::text, '2');
  reset role;
  update account_status set state = 'active', deletion_due_at = null where account_id = v_ola;
  raise notice '--- account verification part 2 passed ---';
end $$;
