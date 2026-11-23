-- Medify — retention of text-message records (iteration 16: R1-R4; p. 122, RA 10173 s. 11)
--
-- Finished texts (accepted, not accepted, failed, cancelled) are deleted once older than
-- system_timing.sms_ledger_days (default 90); queued and sending ones never are. Its own user:
--   b1600000-...-0001 Ada  639170016001
-- Runs in one transaction that is rolled back. Every check raises on failure.
-- Local development only.

begin;
set local timezone to 'UTC';

delete from auth.users where id::text like 'b1600000-0000-4000-8000-00000000000%';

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
  select ('b1600000-0000-4000-8000-00000000000' || p_n)::uuid;
$$;

-- A pairing-notice text for Ada, aged p_days, in the given status.
create function pg_temp.mk_text(p_status text, p_days int) returns uuid language plpgsql as $$
declare v_notice uuid; v_id uuid;
begin
  insert into notices (recipient_id, kind, payload)
  values (pg_temp.u(1), 'companion_left', '{"companion_name":"Ben"}') returning id into v_notice;
  update sms_messages
     set status = p_status::sms_status,
         created_at = now() - make_interval(days => p_days),
         handed_off_at = case when p_status in ('accepted', 'not_accepted') then now() - make_interval(days => p_days) end,
         cancel_reason = case when p_status = 'cancelled' then 'pairing_ended' end
   where notice_id = v_notice
  returning id into v_id;
  if v_id is null then raise exception 'FAIL setup: no text queued for the notice'; end if;
  return v_id;
end $$;

create function pg_temp.exists_text(p_id uuid) returns text language sql as $$
  select (exists (select 1 from sms_messages where id = p_id))::text;
$$;

do $$ begin perform pg_temp.mk_user(pg_temp.u(1), '639170016001', 'Ada Ledger16'); end $$;
delete from sms_messages where recipient_id = pg_temp.u(1);

-- R1. Only the service role
do $$
declare v_cfg text[];
begin
  raise notice '--- R1 privileges ---';
  perform pg_temp.expect('R1 anon cannot purge texts',
    has_function_privilege('anon', 'purge_old_sms_messages(timestamptz,int)', 'execute')::text, 'false');
  perform pg_temp.expect('R1 a signed-in account cannot purge texts',
    has_function_privilege('authenticated', 'purge_old_sms_messages(timestamptz,int)', 'execute')::text, 'false');
  perform pg_temp.expect('R1 the service role can purge texts',
    has_function_privilege('service_role', 'purge_old_sms_messages(timestamptz,int)', 'execute')::text, 'true');
  select p.proconfig into v_cfg from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'purge_old_sms_messages';
  perform pg_temp.expect('R1 pins its search_path', (v_cfg @> array['search_path=public, pg_temp'])::text, 'true');
  perform pg_temp.expect('R1 default is 90 days',
    (select sms_ledger_days::text from system_timing where id), '90');
end $$;

-- R2. Finished and old: deleted. Recent, or still at work: kept.
do $$
declare
  s text;
  v_old uuid[] := '{}';
  v_new uuid[] := '{}';
  v_queued uuid;
  v_sending uuid;
  v_id uuid;
  n int;
begin
  raise notice '--- R2 what is deleted ---';
  foreach s in array array['accepted', 'not_accepted', 'failed', 'cancelled'] loop
    v_old := v_old || pg_temp.mk_text(s, 91);
    v_new := v_new || pg_temp.mk_text(s, 89);
  end loop;
  v_queued := pg_temp.mk_text('queued', 200);
  v_sending := pg_temp.mk_text('sending', 200);
  update sms_messages set claimed_at = now() - interval '200 days', attempts = 1 where id = v_sending;

  n := purge_old_sms_messages(now(), 1000);
  perform pg_temp.expect('R2 four old finished texts deleted (at least)', (n >= 4)::text, 'true');
  foreach v_id in array v_old loop
    perform pg_temp.expect('R2 old finished text gone', pg_temp.exists_text(v_id), 'false');
  end loop;
  foreach v_id in array v_new loop
    perform pg_temp.expect('R2 89-day-old finished text kept', pg_temp.exists_text(v_id), 'true');
  end loop;
  perform pg_temp.expect('R2 old queued text kept', pg_temp.exists_text(v_queued), 'true');
  perform pg_temp.expect('R2 old sending text kept', pg_temp.exists_text(v_sending), 'true');
end $$;

-- R3. Batch size, bad limits, a future time
do $$
declare v_a uuid; v_b uuid; v_c uuid; n int;
begin
  raise notice '--- R3 limits and time ---';
  delete from sms_messages where status not in ('queued', 'sending')
     and created_at < now() - interval '90 days';
  v_a := pg_temp.mk_text('accepted', 120);
  v_b := pg_temp.mk_text('accepted', 121);
  v_c := pg_temp.mk_text('accepted', 60);
  perform pg_temp.expect('R3 one at a time', purge_old_sms_messages(now(), 1)::text, '1');
  perform pg_temp.expect('R3 the oldest first', pg_temp.exists_text(v_b), 'false');
  perform pg_temp.expect('R3 the next one is left for the next batch', pg_temp.exists_text(v_a), 'true');
  perform pg_temp.expect_error('select purge_old_sms_messages(now(), 0)', 'MDV01', 'R3 limit 0 refused');
  perform pg_temp.expect_error('select purge_old_sms_messages(now(), 5001)', 'MDV01', 'R3 limit 5001 refused');
  perform pg_temp.expect_error('select purge_old_sms_messages(now(), null)', 'MDV01', 'R3 no limit refused');
  -- 40 days ahead would make the 60-day-old text look 100 days old; the clamp keeps it.
  n := purge_old_sms_messages(now() + interval '40 days', 1000);
  perform pg_temp.expect('R3 a future time is clamped', pg_temp.exists_text(v_c), 'true');
  perform pg_temp.expect('R3 the clamped run still deletes the old one', pg_temp.exists_text(v_a), 'false');
end $$;

-- R4. The setting
do $$
declare v_c uuid;
begin
  raise notice '--- R4 the setting ---';
  perform pg_temp.expect_error('update system_timing set sms_ledger_days = 29 where id', '23514', 'R4 29 days refused');
  perform pg_temp.expect_error('update system_timing set sms_ledger_days = 731 where id', '23514', 'R4 731 days refused');
  v_c := pg_temp.mk_text('failed', 45);
  update system_timing set sms_ledger_days = 30 where id;
  perform purge_old_sms_messages(now(), 1000);
  perform pg_temp.expect('R4 a shorter setting is honoured', pg_temp.exists_text(v_c), 'false');
end $$;

rollback;
\echo 'sms retention verification passed'
