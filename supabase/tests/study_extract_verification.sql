-- Medify — the de-identified study extract (iteration 16: S1-S4; p. 122, p. 121)
--
-- study_extract(codes) gives, for the listed respondents only, the dispatch and receipt times,
-- the alert delivery status and the gateway's answer for every text, keyed by respondent code:
-- never an id, a name, a number, a medicine or a scheduled time. Its own users:
--   b1600000-...-0011 Ada  639170016011  primary user (code P01)
--   b1600000-...-0012 Ben  639170016012  Ada's companion (code C01)
--   b1600000-...-0013 Cal  639170016013  not in the codes list
-- Runs in one transaction that is rolled back. Every check raises on failure.
-- Local development only.

begin;
set local timezone to 'UTC';

delete from auth.users where id::text like 'b1600000-0000-4000-8000-00000000001%';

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

create function pg_temp.codes() returns jsonb language sql as $$
  select '[{"phone":"0917 001 6011","code":"P01"},{"phone":"+639170016012","code":"C01"},
           {"phone":"09170016099","code":"P02"}]'::jsonb;
$$;

create temporary table s_ids (name text primary key, id uuid) on commit drop;

do $$
declare
  v_pairing uuid;
  v_med uuid;
  v_dose uuid;
  v_alert uuid;
  v_notice uuid;
begin
  perform pg_temp.mk_user(pg_temp.u(11), '639170016011', 'Ada Extract16');
  perform pg_temp.mk_user(pg_temp.u(12), '639170016012', 'Ben Extract16');
  perform pg_temp.mk_user(pg_temp.u(13), '639170016013', 'Cal Extract16');
  insert into pairings (primary_user_id, companion_id, invited_phone, status, responded_at, active_since)
  values (pg_temp.u(11), pg_temp.u(12), '+639170016012', 'active', now() - interval '1 day', now() - interval '1 day')
  returning id into v_pairing;
  insert into pairing_signals (pairing_id, primary_user_id, companion_id)
  values (v_pairing, pg_temp.u(11), pg_temp.u(12));

  perform pg_temp.act_as(pg_temp.u(11));
  v_med := (save_medicine(jsonb_build_object('name', 'Zextractol', 'dosage', '7 mg', 'form', 'tablet',
    'meal_requirement', 'none', 'priority', 'high',
    'regimen', '{"type":"daily","slots":[{"timing":{"kind":"fixed","time":"08:00"}}]}'::jsonb))
    ->> 'medication_id')::uuid;
  reset role;
  insert into dose_events (medication_id, owner_id, scheduled_for, schedule_kind)
  values (v_med, pg_temp.u(11), now() - interval '3 hours', 'clock')
  returning id into v_dose;

  -- Clear whatever the setup queued, so only the texts below exist for these accounts.
  delete from sms_messages where recipient_id in (pg_temp.u(11), pg_temp.u(12), pg_temp.u(13));

  -- A prompt to Ada, handed over 2.5 s after it was due and accepted.
  insert into sms_messages (kind, recipient_id, dose_event_id, due_at, created_at, status, attempts,
                            handed_off_at, gateway, gateway_ref)
  values ('due_prompt', pg_temp.u(11), v_dose, now() - interval '3 hours', now() - interval '3 hours',
          'accepted', 1, now() - interval '3 hours' + interval '2.5 seconds', 'log', 'ref-secret-1');

  -- A stage 1 alert to Ben, read in the app; its text was not accepted.
  insert into alerts (dose_event_id, pairing_id, primary_user_id, stage, dispatched_at, delivery_status, was_unverified)
  values (v_dose, v_pairing, pg_temp.u(11), 1, now() - interval '2 hours', 'sent', true)
  returning id into v_alert;
  insert into notices (recipient_id, kind, pairing_id, alert_id, dose_event_id, payload, created_at, read_at)
  values (pg_temp.u(12), 'dose_not_confirmed', v_pairing, v_alert, v_dose,
          jsonb_build_object('stage', 1, 'medication_name', 'Zextractol', 'primary_name', 'Ada Extract16'),
          now() - interval '2 hours', now() - interval '1 hour')
  returning id into v_notice;
  update sms_messages
     set status = 'not_accepted', attempts = 1, handed_off_at = due_at + interval '1 second',
         created_at = now() - interval '2 hours', gateway = 'log', last_error = 'number 639170016012 refused'
   where notice_id = v_notice;
  insert into s_ids values ('alert_notice', v_notice);

  -- A pairing notice to Ada (cancelled), and one to Cal (not in the list).
  insert into notices (recipient_id, kind, payload)
  values (pg_temp.u(11), 'companion_left', '{"companion_name":"Ben Extract16"}') returning id into v_notice;
  update sms_messages set status = 'cancelled', cancel_reason = 'recipient_inactive' where notice_id = v_notice;
  insert into notices (recipient_id, kind, payload)
  values (pg_temp.u(13), 'companion_left', '{"companion_name":"Ben Extract16"}');
end $$;

-- S1. Only the service role
do $$
declare v_cfg text[];
begin
  raise notice '--- S1 privileges ---';
  perform pg_temp.expect('S1 anon cannot extract',
    has_function_privilege('anon', 'study_extract(jsonb)', 'execute')::text, 'false');
  perform pg_temp.expect('S1 a signed-in account cannot extract',
    has_function_privilege('authenticated', 'study_extract(jsonb)', 'execute')::text, 'false');
  perform pg_temp.expect('S1 the service role can extract',
    has_function_privilege('service_role', 'study_extract(jsonb)', 'execute')::text, 'true');
  select p.proconfig into v_cfg from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'study_extract';
  perform pg_temp.expect('S1 pins its search_path', (v_cfg @> array['search_path=public, pg_temp'])::text, 'true');
end $$;

-- S2. The codes list is checked, and nothing is returned when it is wrong
do $$
declare v_many jsonb;
begin
  raise notice '--- S2 validation ---';
  perform pg_temp.expect_error($q$select study_extract('{"phone":"09170016011","code":"P01"}')$q$, 'MDV01', 'S2 not a list');
  perform pg_temp.expect_error($q$select study_extract('[]')$q$, 'MDV01', 'S2 an empty list');
  perform pg_temp.expect_error($q$select study_extract(null)$q$, 'MDV01', 'S2 no list');
  perform pg_temp.expect_error($q$select study_extract('[{"phone":"12345","code":"P01"}]')$q$, 'MDV01', 'S2 a bad number');
  perform pg_temp.expect_error($q$select study_extract('[{"phone":"09170016011","code":"P 01"}]')$q$, 'MDV01', 'S2 a bad code');
  perform pg_temp.expect_error($q$select study_extract('[{"phone":"09170016011","code":"P0123456789012345"}]')$q$,
    'MDV01', 'S2 a code over 16 characters');
  perform pg_temp.expect_error($q$select study_extract('[{"phone":"09170016011"}]')$q$, 'MDV01', 'S2 no code');
  perform pg_temp.expect_error($q$select study_extract('["09170016011"]')$q$, 'MDV01', 'S2 an entry that is not an object');
  perform pg_temp.expect_error(
    $q$select study_extract('[{"phone":"09170016011","code":"P01"},{"phone":"+639170016011","code":"P02"}]')$q$,
    'MDV01', 'S2 the same number twice');
  perform pg_temp.expect_error(
    $q$select study_extract('[{"phone":"09170016011","code":"P01"},{"phone":"09170016012","code":"P01"}]')$q$,
    'MDV01', 'S2 the same code twice');
  select jsonb_agg(jsonb_build_object('phone', '0917' || lpad(i::text, 7, '0'), 'code', 'X' || i)) into v_many
    from generate_series(1, 501) i;
  perform pg_temp.expect_error(format('select study_extract(%L)', v_many), 'MDV01', 'S2 more than 500');
end $$;

-- S3. The rows
do $$
declare
  r jsonb := study_extract(pg_temp.codes());
  v_rows jsonb := r->'rows';
  v_prompt jsonb;
  v_alert jsonb;
  v_notice jsonb;
begin
  raise notice '--- S3 rows ---';
  perform pg_temp.expect('S3 the unmatched code is listed', (r->'unmatched')::text, '["P02"]');
  perform pg_temp.expect('S3 three rows (Cal is not listed)', jsonb_array_length(v_rows)::text, '3');
  select e into v_prompt from jsonb_array_elements(v_rows) e where e->>'message_kind' = 'due_prompt';
  select e into v_alert from jsonb_array_elements(v_rows) e where e->>'message_kind' = 'companion_alert';
  select e into v_notice from jsonb_array_elements(v_rows) e where e->>'message_kind' = 'pairing_notice';
  perform pg_temp.expect('S3 prompt: to P01', v_prompt->>'respondent_code', 'P01');
  perform pg_temp.expect('S3 prompt: about P01', v_prompt->>'subject_code', 'P01');
  perform pg_temp.expect('S3 prompt: accepted', v_prompt->>'gateway_status', 'accepted');
  perform pg_temp.expect('S3 prompt: 2.5 seconds to hand-off', v_prompt->>'seconds_to_hand_off', '2.500');
  perform pg_temp.expect('S3 prompt: no alert fields', coalesce(v_prompt->>'alert_delivery_status', 'null'), 'null');
  perform pg_temp.expect('S3 alert: to C01', v_alert->>'respondent_code', 'C01');
  perform pg_temp.expect('S3 alert: about P01', v_alert->>'subject_code', 'P01');
  perform pg_temp.expect('S3 alert: stage 1', v_alert->>'stage', '1');
  perform pg_temp.expect('S3 alert: unverified', v_alert->>'unverified', 'true');
  perform pg_temp.expect('S3 alert: delivery status', v_alert->>'alert_delivery_status', 'sent');
  perform pg_temp.expect('S3 alert: not accepted by the gateway', v_alert->>'gateway_status', 'not_accepted');
  perform pg_temp.expect('S3 alert: dispatched', (v_alert->>'alert_dispatched_at' is not null)::text, 'true');
  perform pg_temp.expect('S3 alert: read in the app',
    ((v_alert->>'read_in_app_at')::timestamptz
      = (select n.read_at from notices n join s_ids s on s.id = n.id where s.name = 'alert_notice'))::text, 'true');
  perform pg_temp.expect('S3 notice: its kind', v_notice->>'notice_kind', 'companion_left');
  perform pg_temp.expect('S3 notice: cancelled, with its reason',
    (v_notice->>'gateway_status') || '/' || (v_notice->>'cancel_reason'), 'cancelled/recipient_inactive');
  perform pg_temp.expect('S3 notice: no subject', coalesce(v_notice->>'subject_code', 'null'), 'null');
  perform pg_temp.expect('S3 notice: never handed over', coalesce(v_notice->>'seconds_to_hand_off', 'null'), 'null');
  perform pg_temp.expect('S3 oldest first', v_rows->0->>'message_kind', 'due_prompt');
end $$;

-- S4. Nothing that identifies anyone, and nothing about the medicine or its schedule
do $$
declare
  r jsonb := study_extract(pg_temp.codes());
  v_text text := r::text;
  v_keys text[];
  v_allowed text[] := array['message_kind', 'notice_kind', 'respondent_code', 'subject_code', 'stage',
    'unverified', 'queued_at', 'handed_off_at', 'seconds_to_hand_off', 'gateway_status', 'cancel_reason',
    'attempts', 'alert_dispatched_at', 'alert_delivery_status', 'read_in_app_at'];
begin
  raise notice '--- S4 de-identified ---';
  perform pg_temp.expect('S4 only the two top-level keys',
    (select string_agg(k, ',' order by k) from jsonb_object_keys(r) k), 'rows,unmatched');
  select array_agg(distinct k) into v_keys from jsonb_array_elements(r->'rows') e, jsonb_object_keys(e) k;
  perform pg_temp.expect('S4 only the planned columns', (v_keys <@ v_allowed)::text, 'true');
  perform pg_temp.expect('S4 every row has every column',
    (select bool_and((select count(*) from jsonb_object_keys(e)) = 15) from jsonb_array_elements(r->'rows') e)::text,
    'true');
  perform pg_temp.expect('S4 no uuid', (v_text ~* '[0-9a-f]{8}-[0-9a-f]{4}-')::text, 'false');
  perform pg_temp.expect('S4 no number', (v_text ~ '9170016')::text, 'false');
  perform pg_temp.expect('S4 no name', (v_text ~* 'extract16')::text, 'false');
  perform pg_temp.expect('S4 no medicine', (v_text ~* 'zextractol|7 mg')::text, 'false');
  perform pg_temp.expect('S4 no gateway reference or error', (v_text ~* 'ref-secret|refused|"log"')::text, 'false');
end $$;

rollback;
\echo 'study extract verification passed'
