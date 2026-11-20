-- Medify — text message verification, part 1 (iteration 13: helpers, S1-S3)
--
-- Part 2 (sms_verification_2.sql) runs in the same session: db:verify concatenates them.
--
-- The text-message ledger: what is queued, when a prompt may be claimed, what is cancelled at
-- hand-off, the follow-up order, and how the gateway's answer is recorded. Its own users:
--   ab000000-...-0001 Ada  639170009701  primary user
--   ab000000-...-0002 Ben  639170009702  Ada's companion (active pairing)
--   ab000000-...-0003 Cal  (no number)   primary user without a number
-- Ada's time zone is chosen so that her local time is about noon, so no dose used here crosses
-- her midnight whatever time the file runs. Every check raises on failure.
--
-- Local development only: this script creates and deletes users.

set timezone to 'UTC';

delete from auth.users where id::text like 'ab000000-0000-4000-8000-00000000000%';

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

create function pg_temp.ada() returns uuid language sql as $$ select 'ab000000-0000-4000-8000-000000000001'::uuid $$;
create function pg_temp.ben() returns uuid language sql as $$ select 'ab000000-0000-4000-8000-000000000002'::uuid $$;
create function pg_temp.cal() returns uuid language sql as $$ select 'ab000000-0000-4000-8000-000000000003'::uuid $$;

-- A medicine with no generated doses (the table owner removes them).
create function pg_temp.med(p_owner uuid, p_name text, p_priority text default 'medium')
returns uuid language plpgsql as $$
declare v uuid;
begin
  perform pg_temp.act_as(p_owner);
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
  select p_med, m.owner_id, p_at, 'clock' from medications m where m.id = p_med returning id;
$$;

create function pg_temp.confirm(p_dose uuid, p_at timestamptz default now())
returns void language sql as $$
  update dose_events set status = 'confirmed', confirmed_at = p_at,
         confirmed_late = p_at >= grace_deadline(dose_events)
   where id = p_dose;
$$;

create function pg_temp.prompt(p_dose uuid, p_now timestamptz default now())
returns text language sql as $$
  select coalesce(r->>'reason', 'claimed sms=' || (r->>'sms')) from claim_due_prompt(p_dose, p_now) r;
$$;

-- This file's texts from one batch (other accounts' queued texts may be taken too; local only).
create function pg_temp.batch() returns jsonb language sql as $$
  select coalesce(jsonb_agg(x), '[]'::jsonb)
    from jsonb_array_elements(claim_sms_batch(now(), 200)) x
   where (x->>'id')::uuid in (select id from sms_messages where recipient_id::text like 'ab000000-%');
$$;

create function pg_temp.st(p_id uuid) returns text language sql as $$
  select status::text || coalesce(':' || cancel_reason, '') from sms_messages where id = p_id;
$$;

create function pg_temp.sms_for(p_dose uuid, p_kind text) returns uuid language sql as $$
  select id from sms_messages where dose_event_id = p_dose and kind::text = p_kind
   order by created_at desc, due_at desc limit 1;
$$;

create function pg_temp.in_batch(p_batch jsonb, p_id uuid) returns jsonb language sql as $$
  select x from jsonb_array_elements(p_batch) x where (x->>'id')::uuid = p_id;
$$;

do $$
declare
  v_hour int := extract(hour from now() at time zone 'UTC')::int;
  v_k int := 12 - v_hour;
  v_zone text := 'Etc/GMT' || case when v_k > 0 then '-' || v_k when v_k < 0 then '+' || (-v_k) else '' end;
begin
  perform pg_temp.mk_user(pg_temp.ada(), '639170009701', 'Ada Sms13');
  perform pg_temp.mk_user(pg_temp.ben(), '639170009702', 'Ben Sms13');
  perform pg_temp.mk_user(pg_temp.cal(), null, 'Cal Sms13');
  update profiles set timezone = v_zone where id = pg_temp.ada();
  with p as (
    insert into pairings (primary_user_id, companion_id, invited_phone, status, responded_at, active_since)
    values (pg_temp.ada(), pg_temp.ben(), '+639170009702', 'active', now() - interval '1 day', now() - interval '1 day')
    returning id, primary_user_id, companion_id)
  insert into pairing_signals (pairing_id, primary_user_id, companion_id)
  select id, primary_user_id, companion_id from p;
end $$;

-- ---------------------------------------------------------------------------
-- S1. Nobody but the server can read the ledger or call the functions
-- ---------------------------------------------------------------------------
do $$
declare
  fn text;
  v_cfg text[];
begin
  raise notice '--- S1 privileges ---';
  perform pg_temp.expect('S1 RLS is on', (select relrowsecurity::text from pg_class where relname = 'sms_messages'), 'true');
  foreach fn in array array['claim_due_prompt(uuid,timestamptz)', 'claim_sms_batch(timestamptz,integer)',
      'record_sms_result(uuid,integer,text,text,text,text,timestamptz)'] loop
    perform pg_temp.expect('S1 anon cannot run ' || fn, has_function_privilege('anon', fn, 'execute')::text, 'false');
    perform pg_temp.expect('S1 a signed-in account cannot run ' || fn,
      has_function_privilege('authenticated', fn, 'execute')::text, 'false');
    perform pg_temp.expect('S1 the server can run ' || fn, has_function_privilege('service_role', fn, 'execute')::text, 'true');
  end loop;
  foreach fn in array array['sms_cancel_reason(sms_messages,timestamptz)', 'sms_message_facts(sms_messages)'] loop
    perform pg_temp.expect('S1 no role can run ' || fn, (has_function_privilege('service_role', fn, 'execute')
      or has_function_privilege('authenticated', fn, 'execute'))::text, 'false');
  end loop;
  perform pg_temp.expect('S1 a signed-in account cannot run the trigger function',
    has_function_privilege('authenticated', 'notices_enqueue_sms()', 'execute')::text, 'false');
  perform pg_temp.expect('S1 a signed-in account cannot read the ledger',
    has_table_privilege('authenticated', 'sms_messages', 'select')::text, 'false');
  perform pg_temp.expect('S1 a signed-in account cannot read the timing view',
    has_table_privilege('authenticated', 'v_sms_timing', 'select')::text, 'false');
  for fn, v_cfg in
    select p.proname, p.proconfig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname in ('claim_due_prompt', 'claim_sms_batch', 'record_sms_result',
       'sms_cancel_reason', 'sms_message_facts', 'notices_enqueue_sms')
  loop
    perform pg_temp.expect('S1 ' || fn || ' pins its search_path',
      (v_cfg @> array['search_path=public, pg_temp'])::text, 'true');
  end loop;
end $$;

do $$
begin
  perform pg_temp.act_as(pg_temp.ada());
  perform pg_temp.expect_error('select * from sms_messages', '42501', 'S1 reading the ledger is refused');
  perform pg_temp.expect_error('select claim_sms_batch()', '42501', 'S1 claiming texts is refused');
  reset role;
end $$;

-- ---------------------------------------------------------------------------
-- S2. Every notice queues one text, with the moment NFR-09 measures from
-- ---------------------------------------------------------------------------
do $$
declare
  v_med uuid := pg_temp.med(pg_temp.ada(), 'S2 Med', 'high');
  v_dose uuid;
  d dose_events;
  r jsonb;
  v_esc int := (select escalation_minutes from system_timing where id);
begin
  raise notice '--- S2 queued with each notice ---';
  v_dose := pg_temp.dose(v_med, now() - interval '2 hours');
  select * into d from dose_events where id = v_dose;
  r := issue_companion_alert(v_dose, 1, false, now());
  perform pg_temp.expect('S2 the alert was issued', r->>'issued', 'true');
  perform pg_temp.expect('S2 one alert text to the companion',
    (select count(*)::text || ' ' || min(recipient_id::text) from sms_messages
      where dose_event_id = v_dose and kind = 'companion_alert'), '1 ' || pg_temp.ben()::text);
  perform pg_temp.expect('S2 stage 1 is owed from the grace deadline',
    (select (due_at = grace_deadline(d))::text from sms_messages
      where notice_id = (r->>'notice_id')::uuid), 'true');
  r := issue_companion_alert(v_dose, 2, false, now());
  perform pg_temp.expect('S2 stage 2 is owed from the escalation',
    (select (due_at = grace_deadline(d) + make_interval(mins => v_esc))::text from sms_messages
      where notice_id = (r->>'notice_id')::uuid), 'true');
  perform pg_temp.confirm(v_dose);
  perform pg_temp.expect('S2 confirming queues one follow-up',
    (select count(*)::text from sms_messages where dose_event_id = v_dose and kind = 'alert_followup'), '1');
  perform pg_temp.expect('S2 the ledger keeps no number and no text',
    (select count(*)::text from information_schema.columns where table_name = 'sms_messages'
      and column_name in ('phone', 'body', 'text', 'to_number', 'message')), '0');
end $$;

-- ---------------------------------------------------------------------------
-- S3. When a prompt may be claimed (FR-27, FR-29, C87)
-- ---------------------------------------------------------------------------
do $$
declare
  v_med uuid := pg_temp.med(pg_temp.ada(), 'S3 Med');
  v_guard uuid := pg_temp.med(pg_temp.ada(), 'S3 Guard');
  v_stop uuid := pg_temp.med(pg_temp.ada(), 'S3 Stopped');
  v_cal uuid := pg_temp.med(pg_temp.cal(), 'S3 Cal');
  v_dose uuid;
  v_first uuid;
begin
  raise notice '--- S3 claiming a prompt ---';
  v_dose := pg_temp.dose(v_med, now() + interval '10 minutes');
  perform pg_temp.expect('S3 not before its time', pg_temp.prompt(v_dose), 'not_due');
  perform pg_temp.expect('S3 a future time is clamped', pg_temp.prompt(v_dose, now() + interval '1 day'), 'not_due');
  perform pg_temp.expect('S3 nothing written when refused',
    (select count(*)::text from notification_dispatches where dose_event_id = v_dose), '0');

  v_dose := pg_temp.dose(v_med, now() - interval '40 minutes');
  perform pg_temp.expect('S3 never at or after the grace deadline', pg_temp.prompt(v_dose), 'too_late');

  v_dose := pg_temp.dose(v_med, now() - interval '5 minutes');
  perform pg_temp.expect('S3 a due dose is claimed with a text', pg_temp.prompt(v_dose), 'claimed sms=true');
  perform pg_temp.expect('S3 the text is owed from the scheduled time',
    (select (due_at = (select scheduled_for from dose_events where id = v_dose))::text || ' ' || status::text
       from sms_messages where dose_event_id = v_dose and kind = 'due_prompt'), 'true queued');
  perform pg_temp.expect('S3 a second claim is refused', pg_temp.prompt(v_dose), 'already_sent');
  perform pg_temp.expect('S3 one dispatch record',
    (select count(*)::text from notification_dispatches where dose_event_id = v_dose), '1');

  v_dose := pg_temp.dose(v_med, now() - interval '3 minutes');
  perform pg_temp.confirm(v_dose);
  perform pg_temp.expect('S3 none for a confirmed dose (FR-29)', pg_temp.prompt(v_dose), 'resolved');
  v_dose := pg_temp.dose(v_med, now() - interval '2 minutes');
  update dose_events set status = 'skipped', skipped_at = now() where id = v_dose;
  perform pg_temp.expect('S3 none for a skipped dose (FR-29)', pg_temp.prompt(v_dose), 'resolved');

  v_first := pg_temp.dose(v_guard, now() - interval '3 hours');
  perform pg_temp.confirm(v_first, now() - interval '10 minutes');
  v_dose := pg_temp.dose(v_guard, now() - interval '2 minutes');
  perform pg_temp.expect('S3 none while the guard runs', pg_temp.prompt(v_dose), 'guarded');
  perform pg_temp.expect('S3 a guarded dose is asked about again later',
    (select count(*)::text from notification_dispatches where dose_event_id = v_dose), '0');

  v_dose := pg_temp.dose(v_stop, now() - interval '5 minutes');
  update medications set is_active = false, stopped_at = now() where id = v_stop;
  perform pg_temp.expect('S3 none for a stopped medicine', pg_temp.prompt(v_dose), 'stopped');

  v_dose := pg_temp.dose(v_cal, now() - interval '5 minutes');
  perform pg_temp.expect('S3 an account without a number gets the dispatch but no text',
    pg_temp.prompt(v_dose), 'claimed sms=false');
  v_dose := pg_temp.dose(v_cal, now() - interval '4 minutes');
  update account_status set state = 'deactivated' where account_id = pg_temp.cal();
  perform pg_temp.expect('S3 none for a deactivated account', pg_temp.prompt(v_dose), 'owner_inactive');
  update account_status set state = 'active' where account_id = pg_temp.cal();
  perform pg_temp.expect('S3 a dose that does not exist', pg_temp.prompt(gen_random_uuid()), 'gone');
end $$;
