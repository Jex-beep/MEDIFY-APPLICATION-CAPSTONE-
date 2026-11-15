-- Medify — retention verification, part 1 (iteration 12: R1-R2; FR-05a, FR-06)
--
-- The one-year purge of deactivated accounts and its SMS warning. Its own users:
--   f0000000-...-0001 Uma  639170009601  deactivated; the purge target
--   f0000000-...-0002 Vic  639170009602  Uma's companion
--   f0000000-...-0003 Wes  639170009603  Uma is Wes's companion
--   f0000000-...-0004 Xia  639170009604  an administrator
--   f0000000-...-0005 Yan  639170009605  deactivated, not due; later in another time zone
--   f0000000-...-0006 Zed  639170009606  deactivated by an administrator
-- Time cannot be moved forward (a future p_now is clamped), so "a year later" is made by moving
-- the stored dates back, as the table owner. Every check raises on failure.
--
-- Part 2 (R3-R6) runs in the same session, straight after this file: it uses these helpers
-- and users (see db:verify in package.json).
--
-- Local development only: this script creates and deletes users. Never run it against a hosted
-- database.

set timezone to 'UTC';

delete from auth.users where id::text like 'f0000000-0000-4000-8000-00000000000%';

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

-- Moves one account's deactivation and its warning p_by into the past: "p_by later".
create function pg_temp.age(p_account uuid, p_by interval)
returns void language plpgsql as $$
begin
  update account_purge_warnings
     set deactivated_at = deactivated_at - p_by, claimed_at = claimed_at - p_by,
         sent_at = sent_at - p_by, purge_not_before = purge_not_before - p_by
   where account_id = p_account;
  update account_status set deactivated_at = deactivated_at - p_by where account_id = p_account;
end $$;

create function pg_temp.due_warnings() returns text language sql as $$
  select coalesce(string_agg(right(x::text, 1), ',' order by x), '')
    from find_due_purge_warnings(now(), 100) x where x::text like 'f0000000-0000-4000-8000-00000000000%';
$$;

create function pg_temp.due_purges() returns text language sql as $$
  select coalesce(string_agg(right(x::text, 1), ',' order by x), '')
    from find_due_deactivated_purges(now(), 100) x where x::text like 'f0000000-0000-4000-8000-00000000000%';
$$;

-- ---------------------------------------------------------------------------
-- R1. Fixture; the date of deactivation; who may run or read what
-- ---------------------------------------------------------------------------
do $$
declare
  v_uma uuid := 'f0000000-0000-4000-8000-000000000001';
  v_vic uuid := 'f0000000-0000-4000-8000-000000000002';
  v_wes uuid := 'f0000000-0000-4000-8000-000000000003';
  v_xia uuid := 'f0000000-0000-4000-8000-000000000004';
  v_yan uuid := 'f0000000-0000-4000-8000-000000000005';
  v_zed uuid := 'f0000000-0000-4000-8000-000000000006';
  v_med uuid;
  fn    text;
  n     int;
begin
  raise notice '--- R1 fixture and privileges ---';
  perform pg_temp.mk_user(v_uma, '639170009601', 'Uma Keep12');
  perform pg_temp.mk_user(v_vic, '639170009602', 'Vic Keep12');
  perform pg_temp.mk_user(v_wes, '639170009603', 'Wes Keep12');
  perform pg_temp.mk_user(v_xia, '639170009604', 'Xia Keep12');
  perform pg_temp.mk_user(v_yan, '639170009605', 'Yan Keep12');
  perform pg_temp.mk_user(v_zed, '639170009606', 'Zed Keep12');
  insert into admins (account_id, note) values (v_xia, 'retention test');

  insert into medications (owner_id, name, dosage, form, regimen_type, priority, meal_requirement,
                           starts_on, regimen_effective_from)
  values (v_uma, 'R1 Losartan', '50 mg', 'tablet', 'daily', 'high', 'none', current_date - 5, now() - interval '5 days')
  returning id into v_med;
  insert into dose_events (medication_id, owner_id, scheduled_for, schedule_kind, status)
  values (v_med, '00000000-0000-0000-0000-000000000000', now() - interval '2 hours', 'clock', 'missed');
  with p as (
    insert into pairings (primary_user_id, companion_id, invited_phone, status, responded_at, active_since)
    values (v_uma, v_vic, '+639170009602', 'active', now() - interval '1 day', now() - interval '1 day'),
           (v_wes, v_uma, '+639170009601', 'active', now() - interval '1 day', now() - interval '1 day')
    returning id, primary_user_id, companion_id)
  insert into pairing_signals (pairing_id, primary_user_id, companion_id)
  select id, primary_user_id, companion_id from p;

  perform pg_temp.expect('R1 an active account has no deactivation date',
    (select deactivated_at::text from account_status where account_id = v_uma), null);
  perform pg_temp.act_as(v_uma);
  perform deactivate_my_account();
  reset role;
  perform pg_temp.expect('R1 deactivating sets the date to now',
    (select (deactivated_at = now())::text from account_status where account_id = v_uma), 'true');
  perform pg_temp.act_as(v_uma);
  perform reactivate_my_account();
  reset role;
  perform pg_temp.expect('R1 reactivating clears it',
    (select deactivated_at::text from account_status where account_id = v_uma), null);

  update account_status set state = 'deactivated' where account_id in (v_uma, v_yan, v_xia);
  begin
    update account_status set deactivated_at = null where account_id = v_uma;
    raise exception 'FAIL R1: a deactivated account may have no date';
  exception when check_violation then
    raise notice 'PASS R1 a deactivated account always has a date';
  end;
  update account_status set state = 'admin_deactivated', deactivated_at = now() - interval '2 years'
   where account_id = v_zed;
  perform pg_temp.expect('R1 an administrator''s deactivation has no date',
    (select deactivated_at::text from account_status where account_id = v_zed), null);

  foreach fn in array array[
    'erase_account_internal(uuid, timestamptz, text)', 'deactivated_purge_is_due(uuid, timestamptz)',
    'deactivated_purge_after()', 'purge_warning_lead()',
    'find_due_purge_warnings(timestamptz, int)', 'claim_purge_warning(uuid, timestamptz)',
    'record_purge_warning_sent(uuid, timestamptz, text, timestamptz)',
    'find_due_deactivated_purges(timestamptz, int)', 'purge_deactivated_account(uuid, timestamptz)',
    'purge_account(uuid, timestamptz)', 'account_status_keep_deactivated_at()'] loop
    if has_function_privilege('anon', fn, 'execute') or has_function_privilege('authenticated', fn, 'execute') then
      raise exception 'FAIL R1: a client role can execute %', fn;
    end if;
  end loop;
  raise notice 'PASS R1 no client role can execute any retention function';
  foreach fn in array array[
    'find_due_purge_warnings(timestamptz, int)', 'claim_purge_warning(uuid, timestamptz)',
    'record_purge_warning_sent(uuid, timestamptz, text, timestamptz)',
    'find_due_deactivated_purges(timestamptz, int)', 'purge_deactivated_account(uuid, timestamptz)',
    'purge_account(uuid, timestamptz)'] loop
    if not has_function_privilege('service_role', fn, 'execute') then
      raise exception 'FAIL R1: service_role cannot execute %', fn;
    end if;
  end loop;
  raise notice 'PASS R1 the service role runs them';
  if has_function_privilege('service_role', 'erase_account_internal(uuid, timestamptz, text)', 'execute') then
    raise exception 'FAIL R1: the unconditional erasure is callable';
  end if;
  raise notice 'PASS R1 the unconditional erasure is internal';

  perform pg_temp.act_as(v_uma);
  begin
    select count(*) into n from account_purge_warnings;
    raise exception 'FAIL R1: an account can read the warnings table';
  exception when insufficient_privilege then
    raise notice 'PASS R1 accounts cannot read the warnings table';
  end;
  reset role;
end $$;

-- ---------------------------------------------------------------------------
-- R2. When a warning is due, and what the claim fixes
-- ---------------------------------------------------------------------------
do $$
declare
  v_uma  uuid := 'f0000000-0000-4000-8000-000000000001';
  v_xia  uuid := 'f0000000-0000-4000-8000-000000000004';
  v_yan  uuid := 'f0000000-0000-4000-8000-000000000005';
  v_zed  uuid := 'f0000000-0000-4000-8000-000000000006';
  v_when timestamptz;
  v_warn account_purge_warnings;
  r      jsonb;
begin
  raise notice '--- R2 warnings ---';
  perform pg_temp.expect('R2 nothing is due on the day of deactivation', pg_temp.due_warnings(), '');
  perform pg_temp.expect('R2 a claim that is not due', claim_purge_warning(v_uma) ->> 'reason', 'not_due');

  -- Uma and the administrator: 20 days short of a year. Yan: 40 days short (no warning yet).
  update account_status set deactivated_at = now() - interval '1 year' + interval '20 days'
   where account_id in (v_uma, v_xia);
  update account_status set deactivated_at = now() - interval '1 year' + interval '40 days'
   where account_id = v_yan;
  perform pg_temp.expect('R2 only Uma is due (not Yan, the administrator or Zed)', pg_temp.due_warnings(), '1');
  perform pg_temp.expect('R2 an administrator is never warned', claim_purge_warning(v_xia) ->> 'reason', 'admin');
  perform pg_temp.expect('R2 an administrator''s deactivation is never warned',
    claim_purge_warning(v_zed) ->> 'reason', 'not_deactivated');
  perform pg_temp.expect('R2 Yan is not due', claim_purge_warning(v_yan) ->> 'reason', 'not_due');
  perform pg_temp.expect('R2 a far-future p_now is clamped',
    claim_purge_warning(v_yan, now() + interval '2 years') ->> 'reason', 'not_due');
  perform pg_temp.expect('R2 an unknown account', claim_purge_warning(gen_random_uuid()) ->> 'reason', 'gone');

  update profiles set contact_number = null where id = v_uma;
  perform pg_temp.expect('R2 no number: not listed', pg_temp.due_warnings(), '');
  perform pg_temp.expect('R2 no number: not claimed', claim_purge_warning(v_uma) ->> 'reason', 'no_phone');
  update profiles set contact_number = '+639170009601' where id = v_uma;

  select deactivated_at into v_when from account_status where account_id = v_uma;
  r := claim_purge_warning(v_uma);
  perform pg_temp.expect('R2 claimed', r ->> 'claimed', 'true');
  perform pg_temp.expect('R2 the number to text', r ->> 'phone', '+639170009601');
  perform pg_temp.expect('R2 exact key set',
    (select string_agg(k, ',' order by k) from jsonb_object_keys(r) k), 'claimed,deactivated_at,keep_until,phone');
  -- A year after deactivation is 20 days away, so the full 30 days from now decide the date.
  perform pg_temp.expect('R2 the stated day is 30 days from now, in Manila',
    r ->> 'keep_until', to_char(((now() + interval '30 days') at time zone 'Asia/Manila')::date, 'YYYY-MM-DD'));
  perform pg_temp.expect('R2 the claim names this deactivation',
    ((r ->> 'deactivated_at')::timestamptz = v_when)::text, 'true');
  select * into v_warn from account_purge_warnings where account_id = v_uma;
  perform pg_temp.expect('R2 no purge before the Manila day after the stated one begins',
    v_warn.purge_not_before::text,
    (((v_warn.keep_until + 1)::timestamp at time zone 'Asia/Manila'))::text);
  perform pg_temp.expect('R2 that is at least 30 days away',
    (v_warn.purge_not_before >= now() + interval '30 days')::text, 'true');
  perform pg_temp.expect('R2 not yet sent', v_warn.sent_at::text, null);

  perform pg_temp.expect('R2 a second claim within the hour', claim_purge_warning(v_uma) ->> 'reason', 'in_progress');
  perform pg_temp.expect('R2 and it is not listed again', pg_temp.due_warnings(), '');
  update account_purge_warnings set claimed_at = now() - interval '61 minutes' where account_id = v_uma;
  perform pg_temp.expect('R2 an unsent claim is listed again after an hour', pg_temp.due_warnings(), '1');
  perform pg_temp.expect('R2 and can be claimed again', claim_purge_warning(v_uma) ->> 'claimed', 'true');
  perform pg_temp.expect('R2 attempts counted',
    (select attempts::text from account_purge_warnings where account_id = v_uma), '2');

  perform pg_temp.expect('R2 the wrong deactivation records nothing',
    record_purge_warning_sent(v_uma, v_when - interval '1 second', 'ref-x') ->> 'reason', 'stale');
  perform pg_temp.expect('R2 an unclaimed account records nothing',
    record_purge_warning_sent(v_yan, (select deactivated_at from account_status where account_id = v_yan), 'ref-y') ->> 'reason',
    'not_claimed');
  perform pg_temp.expect('R2 recorded', record_purge_warning_sent(v_uma, v_when, '  ref-123  ') ->> 'recorded', 'true');
  perform pg_temp.expect('R2 the gateway reference is kept',
    (select gateway_ref from account_purge_warnings where account_id = v_uma), 'ref-123');
  perform pg_temp.expect('R2 recording twice', record_purge_warning_sent(v_uma, v_when, 'ref-9') ->> 'reason', 'not_claimed');
  perform pg_temp.expect('R2 a sent warning is not claimed again', claim_purge_warning(v_uma) ->> 'reason', 'already_sent');
  perform pg_temp.expect('R2 nor listed', pg_temp.due_warnings(), '');
end $$;
