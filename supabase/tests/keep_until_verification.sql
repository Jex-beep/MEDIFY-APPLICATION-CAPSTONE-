-- Medify — the purge date on the reactivation prompt (iteration 16: K1-K4; FR-05a, it-12 D4)
--
-- deactivated_keep_until(account, now) is the day the 30-day warning text states, or before any
-- warning the earliest day it could state: the account's local day of the later of "one year
-- after deactivation" and "now + 30 days". Null whenever the one-year purge cannot happen.
-- Its own users (b1600000-...-002N): Ada deactivated, Ben active, Cal deletion requested,
-- Dee admin-deactivated, Eve deactivated administrator, Fay deactivated without a number.
-- Runs in one transaction that is rolled back. Every check raises on failure.
-- Local development only.

begin;
set local timezone to 'UTC';

delete from auth.users where id::text like 'b1600000-0000-4000-8000-00000000002%';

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
  select ('b1600000-0000-4000-8000-0000000000' || p_n)::uuid;
$$;

create function pg_temp.keep(p_n int, p_now text) returns text language sql as $$
  select coalesce(deactivated_keep_until(pg_temp.u(p_n), p_now::timestamptz)::text, 'null');
$$;

do $$
begin
  perform pg_temp.mk_user(pg_temp.u(21), '639170016021', 'Ada Keep16');
  perform pg_temp.mk_user(pg_temp.u(22), '639170016022', 'Ben Keep16');
  perform pg_temp.mk_user(pg_temp.u(23), '639170016023', 'Cal Keep16');
  perform pg_temp.mk_user(pg_temp.u(24), '639170016024', 'Dee Keep16');
  perform pg_temp.mk_user(pg_temp.u(25), '639170016025', 'Eve Keep16');
  perform pg_temp.mk_user(pg_temp.u(26), '639170016026', 'Fay Keep16');
  -- 17:00 UTC is 01:00 the next day in Manila: the local day must be read in Manila.
  update account_status set state = 'deactivated', deactivated_at = '2025-12-14 17:00Z'
   where account_id in (pg_temp.u(21), pg_temp.u(25), pg_temp.u(26));
  update account_status set state = 'deletion_requested', deletion_due_at = now() + interval '30 days'
   where account_id = pg_temp.u(23);
  update account_status set state = 'admin_deactivated' where account_id = pg_temp.u(24);
  insert into admins (account_id, note) values (pg_temp.u(25), 'keep-until verification');
  update profiles set contact_number = null where id = pg_temp.u(26);
end $$;

-- K1. Who may call what
do $$
declare fn text; v_cfg text[];
begin
  raise notice '--- K1 privileges ---';
  perform pg_temp.expect('K1 no client role can run the internal date',
    (has_function_privilege('anon', 'deactivated_keep_until(uuid,timestamptz)', 'execute')
      or has_function_privilege('authenticated', 'deactivated_keep_until(uuid,timestamptz)', 'execute'))::text, 'false');
  perform pg_temp.expect('K1 anon cannot ask for a date',
    has_function_privilege('anon', 'my_deactivated_keep_until()', 'execute')::text, 'false');
  perform pg_temp.expect('K1 a signed-in account can ask for its own date',
    has_function_privilege('authenticated', 'my_deactivated_keep_until()', 'execute')::text, 'true');
  for fn, v_cfg in
    select p.proname, p.proconfig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname in ('deactivated_keep_until', 'my_deactivated_keep_until')
  loop
    perform pg_temp.expect('K1 ' || fn || ' pins its search_path',
      (v_cfg @> array['search_path=public, pg_temp'])::text, 'true');
  end loop;
end $$;

-- K2. No date when the one-year purge cannot happen
do $$
begin
  raise notice '--- K2 no date ---';
  perform pg_temp.expect('K2 active', pg_temp.keep(22, '2026-01-01Z'), 'null');
  perform pg_temp.expect('K2 deletion requested', pg_temp.keep(23, '2026-01-01Z'), 'null');
  perform pg_temp.expect('K2 deactivated by an administrator', pg_temp.keep(24, '2026-01-01Z'), 'null');
  perform pg_temp.expect('K2 an administrator', pg_temp.keep(25, '2026-01-01Z'), 'null');
  perform pg_temp.expect('K2 no number (cannot be warned, so never purged)', pg_temp.keep(26, '2026-01-01Z'), 'null');
  perform pg_temp.expect('K2 an unknown account', coalesce(deactivated_keep_until(gen_random_uuid(), now())::text, 'null'), 'null');
end $$;

-- K3. Before any warning
do $$
begin
  raise notice '--- K3 not yet warned ---';
  perform pg_temp.expect('K3 one year after deactivation, as a Manila day',
    pg_temp.keep(21, '2026-01-01Z'), '2026-12-15');
  perform pg_temp.expect('K3 within the last 30 days: now + 30 days',
    pg_temp.keep(21, '2026-12-01Z'), '2026-12-31');
  perform pg_temp.expect('K3 now + 30 days read in Manila too',
    pg_temp.keep(21, '2026-12-01 16:30Z'), '2027-01-01');
  insert into account_purge_warnings (account_id, deactivated_at, keep_until, purge_not_before, claimed_at, sent_at)
  values (pg_temp.u(21), '2025-12-14 17:00Z', '2026-12-20', '2026-12-20 16:00Z', '2026-11-19Z', null);
  perform pg_temp.expect('K3 a warning claimed but not accepted is not a date',
    pg_temp.keep(21, '2026-12-01Z'), '2026-12-31');
  update account_purge_warnings set deactivated_at = '2024-01-01Z', claimed_at = '2024-11-01Z', sent_at = '2024-11-01Z', keep_until = '2024-12-01'
   where account_id = pg_temp.u(21);
  perform pg_temp.expect('K3 a warning for an earlier deactivation is ignored',
    pg_temp.keep(21, '2026-01-01Z'), '2026-12-15');
end $$;

-- K4. After the warning was accepted, and the caller's own date
do $$
declare v_mine text;
begin
  raise notice '--- K4 warned ---';
  update account_purge_warnings
     set deactivated_at = '2025-12-14 17:00Z', keep_until = '2027-01-05', claimed_at = '2026-12-05Z', sent_at = '2026-12-05Z'
   where account_id = pg_temp.u(21);
  perform pg_temp.expect('K4 the date the text gave', pg_temp.keep(21, '2026-12-10Z'), '2027-01-05');
  perform pg_temp.expect('K4 still that date later on', pg_temp.keep(21, '2027-01-05 10:00Z'), '2027-01-05');
  perform pg_temp.act_as(pg_temp.u(21));
  v_mine := coalesce(my_deactivated_keep_until()::text, 'null');
  reset role;
  perform pg_temp.expect('K4 the account reads its own date', v_mine, '2027-01-05');
  perform pg_temp.act_as(pg_temp.u(22));
  v_mine := coalesce(my_deactivated_keep_until()::text, 'null');
  reset role;
  perform pg_temp.expect('K4 an active account has none', v_mine, 'null');
end $$;

rollback;
\echo 'keep-until verification passed'
