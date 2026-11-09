-- Medify — companions verification, part 2 (iteration 4: V7-V14)
--
-- FR-06 notices, issuing alerts (FR-32-34, C13-C17), late confirmation (FR-30c),
-- transparency of the "your companion was told" claim, notices RLS, live signals, the sync
-- heartbeat and grants. Recreates the part-1 users with a fresh active pairing Pia -> Carlo.

\set ON_ERROR_STOP on
set client_min_messages to notice;
set timezone to 'Asia/Manila';

delete from auth.users where id in (
  '44444444-4444-4444-4444-444444444444', '55555555-5555-5555-5555-555555555555',
  '66666666-6666-6666-6666-666666666666', '77777777-7777-7777-7777-777777777777');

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

create function pg_temp.mk_med(p_owner uuid, p_name text)
returns uuid language sql as $$
  insert into medications (owner_id, name, dosage, form, regimen_type, priority, meal_requirement,
                           starts_on, regimen_effective_from)
  values (p_owner, p_name, '1 mg', 'tablet', 'daily', 'high', 'none',
          current_date - 30, now() - interval '30 days')
  returning id;
$$;

-- A high-priority clock dose (grace 15 minutes) on its own medicine.
create function pg_temp.mk_dose(p_owner uuid, p_at timestamptz, p_status dose_status default 'pending')
returns uuid language sql as $$
  insert into dose_events (medication_id, owner_id, scheduled_for, schedule_kind, status, confirmed_at)
  values (pg_temp.mk_med(p_owner, 'Med ' || to_char(p_at, 'HH24MISS')), p_owner, p_at, 'clock', p_status,
          case when p_status = 'confirmed' then now() end)
  returning id;
$$;

create function pg_temp.issue(p_dose uuid, p_stage int default 1, p_now timestamptz default now())
returns jsonb language sql as $$
  select issue_companion_alert(p_dose, p_stage, false, p_now);
$$;

create function pg_temp.reason(p jsonb) returns text language sql as $$
  select coalesce(p ->> 'reason', 'issued');
$$;

create function pg_temp.pair(p_primary uuid, p_companion uuid) returns uuid language sql as $$
  update pairings set status = 'revoked', revoked_at = now(), ended_by = 'primary'
   where primary_user_id = p_primary and status in ('active', 'paused');
  with p as (
    insert into pairings (primary_user_id, companion_id, invited_phone, status, responded_at, active_since)
    values (p_primary, p_companion, '+639170009002', 'active', now() - interval '1 day', now() - interval '1 day')
    returning id, primary_user_id, companion_id)
  insert into pairing_signals (pairing_id, primary_user_id, companion_id)
  select id, primary_user_id, companion_id from p
  returning pairing_id;
$$;

-- Late confirmation needs the dose's grace to have ended on the same local day (FR-30b), so
-- the late checks use doses 16 minutes old and skip only in the first 17 minutes after midnight.
create function pg_temp.can_confirm_late() returns boolean language sql as $$
  select now() - interval '17 minutes' >= current_date::timestamptz;
$$;

do $$
begin
  perform pg_temp.mk_user('44444444-4444-4444-4444-444444444444', '639170009001', 'Pia');
  perform pg_temp.mk_user('55555555-5555-5555-5555-555555555555', '639170009002', 'Carlo');
  perform pg_temp.mk_user('66666666-6666-6666-6666-666666666666', '639170009003', 'Sam');
  perform pg_temp.pair('44444444-4444-4444-4444-444444444444', '55555555-5555-5555-5555-555555555555');
end $$;

-- ---------------------------------------------------------------------------
-- V7. FR-06 notices
-- ---------------------------------------------------------------------------
do $$
declare
  v_pia   uuid := '44444444-4444-4444-4444-444444444444';
  v_carlo uuid := '55555555-5555-5555-5555-555555555555';
  v_pair  uuid := (select id from pairings where primary_user_id = '44444444-4444-4444-4444-444444444444' and status = 'active');
  v_dose  uuid;
begin
  raise notice '--- V7 FR-06 ---';
  update account_status set state = 'deactivated' where account_id = v_pia;
  if not exists (select 1 from notices where recipient_id = v_carlo and kind = 'primary_suspended'
                   and payload = '{"primary_name":"Pia","reason":"deactivated"}'::jsonb) then
    raise exception 'FAIL FR-06: no primary_suspended notice for Carlo';
  end if;
  perform pg_temp.act_as(v_carlo);
  perform pg_temp.expect_error(format('select companion_medicines(%L)', v_pair), 'MDP01', 'V7 read while Pia is deactivated');
  perform pg_temp.act_as(v_pia);
  perform reactivate_my_account();
  reset role;
  if not exists (select 1 from notices where recipient_id = v_carlo and kind = 'primary_resumed'
                   and payload = '{"primary_name":"Pia"}'::jsonb) then
    raise exception 'FAIL FR-06: no primary_resumed notice after reactivate_my_account';
  end if;
  raise notice 'PASS FR-06: suspension and resumption of the primary user notify the companion';

  update account_status set state = 'deactivated' where account_id = v_carlo;
  v_dose := pg_temp.mk_dose(v_pia, now() - interval '30 minutes');
  if not exists (select 1 from notices where recipient_id = v_pia and kind = 'companion_suspended'
                   and payload = '{"companion_name":"Carlo"}'::jsonb)
     or pg_temp.reason(pg_temp.issue(v_dose)) <> 'no_companion'
     or exists (select 1 from alerts where dose_event_id = v_dose) then
    raise exception 'FAIL C24: an inactive companion was alerted, or Pia was not told';
  end if;
  update account_status set state = 'active' where account_id = v_carlo;
  if not exists (select 1 from notices where recipient_id = v_pia and kind = 'companion_resumed') then
    raise exception 'FAIL FR-06: no companion_resumed notice';
  end if;
  raise notice 'PASS C24: an inactive companion gets no alert; Pia is told both ways';
end $$;

-- ---------------------------------------------------------------------------
-- V8. Alerts (FR-32-34, C13-C17)
-- ---------------------------------------------------------------------------
do $$
declare
  v_pia   uuid := '44444444-4444-4444-4444-444444444444';
  v_carlo uuid := '55555555-5555-5555-5555-555555555555';
  v_sam   uuid := '66666666-6666-6666-6666-666666666666';
  v_d     uuid;
  v_r     jsonb;
  v_grace timestamptz;
begin
  raise notice '--- V8 alerts ---';
  v_d := pg_temp.mk_dose(v_pia, now() - interval '30 minutes');
  perform pg_temp.act_as(v_pia);
  perform pg_temp.expect_error(format('select issue_companion_alert(%L, 1, false)', v_d), '42501',
    'V8 issue_companion_alert as authenticated');
  reset role;

  v_r := pg_temp.issue(pg_temp.mk_dose(v_sam, now() - interval '30 minutes'));
  if pg_temp.reason(v_r) <> 'no_companion' then raise exception 'FAIL V8: no pairing gave %', v_r; end if;

  update dose_events set dosage = '250 mg' where id = v_d;   -- a taper / override amount
  v_r := pg_temp.issue(v_d);
  if not (v_r ->> 'issued')::boolean
     or (select delivery_status from alerts where dose_event_id = v_d and stage = 1) <> 'sent'
     or (select string_agg(k, ',' order by k) from notices n, jsonb_object_keys(n.payload) k
          where n.alert_id = (v_r ->> 'alert_id')::uuid)
        <> 'dosage,medication_name,primary_name,schedule_kind,scheduled_for,stage,unverified,window_name'
     or (select payload ->> 'dosage' from notices where alert_id = (v_r ->> 'alert_id')::uuid) <> '250 mg'
     or (select recipient_id from notices where alert_id = (v_r ->> 'alert_id')::uuid) <> v_carlo then
    raise exception 'FAIL FR-34: issued alert gave %', v_r;
  end if;
  raise notice 'PASS FR-34/C15: alert row (sent) and notice written together; payload is exactly the D6 set';
  if pg_temp.reason(pg_temp.issue(v_d)) <> 'already_sent' then raise exception 'FAIL V8: same stage twice'; end if;
  if pg_temp.reason(pg_temp.issue(pg_temp.mk_dose(v_pia, now() - interval '30 minutes', 'confirmed'))) <> 'resolved' then
    raise exception 'FAIL V8: a confirmed dose was alerted';
  end if;
  v_d := pg_temp.mk_dose(v_pia, now() - interval '5 minutes');
  if pg_temp.reason(pg_temp.issue(v_d, 1, now() - interval '5 minutes')) <> 'not_due' then
    raise exception 'FAIL V8: before grace was not not_due';
  end if;
  v_d := pg_temp.mk_dose(v_pia, now() - interval '2 days', 'missed');
  if pg_temp.reason(pg_temp.issue(v_d)) <> 'before_pairing' then
    raise exception 'FAIL C17: a dose missed before the pairing was alerted';
  end if;
  raise notice 'PASS V8: already_sent, resolved, not_due and before_pairing (C17)';

  -- FR-33: the escalation goes to the same companion, or not at all. Every p_now is in the
  -- past: issue_companion_alert caps p_now at now() (migration 5).
  v_d := pg_temp.mk_dose(v_pia, now() - interval '3 hours');
  v_grace := (select grace_deadline(d) from dose_events d where d.id = v_d);
  perform pg_temp.issue(v_d, 1, v_grace + interval '1 minute');
  if pg_temp.reason(pg_temp.issue(v_d, 2, v_grace + interval '30 minutes')) <> 'not_due' then
    raise exception 'FAIL FR-33: stage 2 before the escalation interval';
  end if;
  perform pg_temp.pair(v_pia, v_sam);
  if pg_temp.reason(pg_temp.issue(v_d, 2, v_grace + interval '61 minutes')) <> 'different_companion' then
    raise exception 'FAIL FR-33: stage 2 went to a different companion';
  end if;
  perform pg_temp.pair(v_pia, v_carlo);
  v_d := pg_temp.mk_dose(v_pia, now() - interval '3 hours 1 minute');
  v_grace := (select grace_deadline(d) from dose_events d where d.id = v_d);
  perform pg_temp.issue(v_d, 1, v_grace + interval '1 minute');
  v_r := pg_temp.issue(v_d, 2, v_grace + interval '60 minutes');
  if pg_temp.reason(v_r) <> 'issued' or (v_r -> 'payload' ->> 'stage') <> '2' then
    raise exception 'FAIL FR-33: stage 2 at grace + 60 min gave %', v_r;
  end if;
  raise notice 'PASS FR-33: stage 2 only after the interval and only to the same companion';

  -- A p_now in the future is capped at now(): nothing can be pre-issued.
  v_d := pg_temp.mk_dose(v_pia, now() + interval '10 minutes');
  if pg_temp.reason(pg_temp.issue(v_d, 1, now() + interval '2 hours')) <> 'not_due'
     or exists (select 1 from alerts where dose_event_id = v_d) then
    raise exception 'FAIL D7: a future p_now issued an alert';
  end if;
  raise notice 'PASS D7: p_now is capped at now()';

  -- FR-24: no alert while paused, and none afterwards for doses missed during the pause.
  v_d := pg_temp.mk_dose(v_pia, now() - interval '20 minutes');
  perform pg_temp.act_as(v_pia);
  perform set_pairing_status((select id from pairings where primary_user_id = v_pia and status = 'active'), 'paused');
  reset role;
  if pg_temp.reason(pg_temp.issue(v_d)) <> 'no_companion' or exists (select 1 from alerts where dose_event_id = v_d) then
    raise exception 'FAIL FR-24: a paused pairing was alerted';
  end if;
  perform pg_temp.act_as(v_pia);
  perform set_pairing_status((select id from pairings where primary_user_id = v_pia and status = 'paused'), 'active');
  reset role;
  if pg_temp.reason(pg_temp.issue(v_d)) <> 'before_pairing' or exists (select 1 from alerts where dose_event_id = v_d) then
    raise exception 'FAIL C17: a dose missed during the pause was alerted after resume';
  end if;
  raise notice 'PASS FR-24/C17: no alert while paused, none later for doses missed during the pause';
  perform pg_temp.pair(v_pia, v_carlo);   -- active since a day ago again, for the next checks

  v_d := pg_temp.mk_dose(v_pia, now() + interval '1 minute');
  if not (select has_alert_recipient from v_scheduler_doses where id = v_d)
     or (select has_alert_recipient from v_scheduler_doses
          where id = pg_temp.mk_dose(v_sam, now() + interval '1 minute')) then
    raise exception 'FAIL D9: has_alert_recipient is wrong';
  end if;
  raise notice 'PASS D9: v_scheduler_doses.has_alert_recipient';

  -- C16: confirmed between the scheduler's read and the alert -> resolved, no alert.
  if pg_temp.can_confirm_late() then
    v_d := pg_temp.mk_dose(v_pia, now() - interval '16 minutes');
    perform pg_temp.act_as(v_pia);
    perform confirm_dose(v_d, true);
    reset role;
    if pg_temp.reason(pg_temp.issue(v_d)) <> 'resolved' or exists (select 1 from alerts where dose_event_id = v_d) then
      raise exception 'FAIL C16: a dose confirmed late was still alerted';
    end if;
    raise notice 'PASS C16: the alert re-checks the dose under its lock';
  else
    raise notice 'SKIP C16: too close to midnight for a same-day late dose';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- V9. Late confirmation (FR-30c)
-- ---------------------------------------------------------------------------
do $$
declare
  v_pia   uuid := '44444444-4444-4444-4444-444444444444';
  v_carlo uuid := '55555555-5555-5555-5555-555555555555';
  v_pair  uuid := (select id from pairings where primary_user_id = '44444444-4444-4444-4444-444444444444' and status = 'active');
  v_d     uuid;
begin
  raise notice '--- V9 late confirmation ---';
  if not pg_temp.can_confirm_late() then
    raise notice 'SKIP V9: too close to midnight for a same-day late dose';
    return;
  end if;
  v_d := pg_temp.mk_dose(v_pia, now() - interval '16 minutes');
  perform pg_temp.issue(v_d);
  perform pg_temp.act_as('66666666-6666-6666-6666-666666666666');
  if companion_will_hear_late(v_d) then raise exception 'FAIL D8: true for a non-owner'; end if;
  perform pg_temp.act_as(v_pia);
  if not companion_will_hear_late(v_d)
     or not (select companion_will_hear_late from v_day_doses where id = v_d) then
    raise exception 'FAIL D8: companion_will_hear_late false for an alerted dose';
  end if;
  perform confirm_dose(v_d, true);
  perform pg_temp.expect_error(format('select confirm_dose(%L, true)', v_d), 'MDS02', 'V9 confirm twice');
  reset role;
  if (select count(*) from notices where dose_event_id = v_d and kind = 'dose_confirmed_late'
        and recipient_id = v_carlo and payload ? 'confirmed_at') <> 1 then
    raise exception 'FAIL FR-30c: expected exactly one dose_confirmed_late notice';
  end if;
  raise notice 'PASS FR-30c: one late notice for the companion who was alerted';

  v_d := pg_temp.mk_dose(v_pia, now() - interval '16 minutes 30 seconds');
  perform pg_temp.issue(v_d);
  perform pg_temp.act_as(v_pia);
  perform set_pairing_status(v_pair, 'paused');
  if companion_will_hear_late(v_d) then raise exception 'FAIL D8: true while paused'; end if;
  perform confirm_dose(v_d, true);
  perform set_pairing_status(v_pair, 'active');
  reset role;
  if exists (select 1 from notices where dose_event_id = v_d and kind = 'dose_confirmed_late') then
    raise exception 'FAIL FR-30c: a paused companion got a late notice';
  end if;
  raise notice 'PASS D8: no late notice and no claim while paused';
end $$;

-- ---------------------------------------------------------------------------
-- V10. Transparency (C15) and V11. Notices RLS
-- ---------------------------------------------------------------------------
do $$
declare
  v_pia   uuid := '44444444-4444-4444-4444-444444444444';
  v_carlo uuid := '55555555-5555-5555-5555-555555555555';
  v_sam   uuid := '66666666-6666-6666-6666-666666666666';
  v_quiet uuid;
  v_told  uuid;
  v_ids   uuid[];
  v_one   uuid;
begin
  raise notice '--- V10 transparency, V11 notices RLS ---';
  v_quiet := pg_temp.mk_dose(v_pia, now() - interval '3 hours', 'missed');
  v_told := pg_temp.mk_dose(v_pia, now() - interval '30 minutes');
  perform pg_temp.issue(v_told);
  if (select companion_notified_at from v_day_doses where id = v_quiet) is not null
     or (select companion_notified_at from v_day_doses where id = v_told)
        is distinct from (select dispatched_at from alerts where dose_event_id = v_told)
     or not exists (select 1 from information_schema.columns
                     where table_name = 'v_day_doses' and column_name = 'companion_will_hear_late') then
    raise exception 'FAIL C15: companion_notified_at is not alert-based';
  end if;
  raise notice 'PASS C15: "your companion was told" only where an alert (and its notice) exists';

  select array_agg(id), min(id::text)::uuid into v_ids, v_one from notices where recipient_id = v_carlo;
  perform pg_temp.act_as(v_carlo);
  if (select count(*) from notices) <> cardinality(v_ids) or exists (select 1 from notices where recipient_id <> v_carlo) then
    raise exception 'FAIL V11: Carlo reads notices that are not his';
  end if;
  perform pg_temp.act_as(v_sam);
  if exists (select 1 from notices where recipient_id <> v_sam) or mark_notices_read(v_ids) <> 0 then
    raise exception 'FAIL V11: Sam read or marked Carlo''s notices';
  end if;
  perform pg_temp.expect_error(format(
    'insert into notices (recipient_id, kind, payload) values (%L, %L, ''{}'')', v_sam, 'companion_left'),
    '42501', 'V11 direct insert');
  perform pg_temp.act_as(v_carlo);
  perform pg_temp.expect_no_write(format('update notices set read_at = now() where id = %L', v_one), 'V11 direct update');
  perform pg_temp.expect_no_write(format('delete from notices where id = %L', v_one), 'V11 direct delete');
  if mark_notices_read(array[v_one]) <> 1 then raise exception 'FAIL V11: mark_notices_read as the recipient'; end if;
  perform pg_temp.expect_error(format('select mark_notices_read(%L::uuid[])',
    (select array_agg(gen_random_uuid()) from generate_series(1, 101))), 'MDV01', 'V11 more than 100 ids');
  reset role;
  raise notice 'PASS V11: notices are read-own, written only by the server';
end $$;

-- ---------------------------------------------------------------------------
-- V12. Signals, V13. Sync heartbeat
-- ---------------------------------------------------------------------------
do $$
declare
  v_pia  uuid := '44444444-4444-4444-4444-444444444444';
  v_pair uuid := (select id from pairings where primary_user_id = '44444444-4444-4444-4444-444444444444' and status = 'active');
  v_d    uuid;
  v_med  uuid;
  n0     bigint;
begin
  raise notice '--- V12 signals, V13 sync ---';
  update pairing_signals set changed_at = now() - interval '1 hour' where pairing_id = v_pair;
  v_d := pg_temp.mk_dose(v_pia, now() + interval '5 minutes');
  update pairing_signals set changed_at = now() - interval '1 hour' where pairing_id = v_pair;
  perform pg_temp.act_as(v_pia);
  perform confirm_dose(v_d);
  reset role;
  if (select changed_at from pairing_signals where pairing_id = v_pair) <> now() then
    raise exception 'FAIL D5: confirm_dose did not bump the signal';
  end if;
  perform pg_temp.act_as('66666666-6666-6666-6666-666666666666');
  -- Strict again since migration 5: an ended pairing keeps no signal row.
  if (select count(*) from pairing_signals) <> 0 then
    raise exception 'FAIL D5: Sam reads signal rows';
  end if;
  reset role;

  -- 20 doses in one statement: the signal row is updated exactly once.
  v_med := pg_temp.mk_med(v_pia, 'Bulk');
  update pairing_signals set changed_at = now() - interval '1 hour' where pairing_id = v_pair;
  select n_tup_upd into n0 from pg_stat_xact_user_tables where relname = 'pairing_signals';
  insert into dose_events (medication_id, owner_id, scheduled_for, schedule_kind)
  select v_med, v_pia, now() + make_interval(hours => g), 'clock' from generate_series(1, 20) g;
  if (select n_tup_upd from pg_stat_xact_user_tables where relname = 'pairing_signals') - n0 <> 1 then
    raise exception 'FAIL D5: bulk generation bumped the signal % times',
      (select n_tup_upd from pg_stat_xact_user_tables where relname = 'pairing_signals') - n0;
  end if;
  raise notice 'PASS D5: confirm_dose bumps the signal; bulk generation bumps it once; strangers read none';

  perform pg_temp.act_as(v_pia);
  perform record_sync();
  reset role;
  if (select last_synced_at from account_sync where account_id = v_pia) is distinct from now()
     or (select owner_last_synced_at from v_scheduler_doses
          where id = pg_temp.mk_dose(v_pia, now() + interval '7 minutes')) < now() then
    raise exception 'FAIL C18: record_sync did not feed owner_last_synced_at';
  end if;
  raise notice 'PASS C18: record_sync feeds v_scheduler_doses.owner_last_synced_at';
end $$;

-- ---------------------------------------------------------------------------
-- V14. Grants
-- ---------------------------------------------------------------------------
do $$
declare
  v_fn text;
begin
  raise notice '--- V14 grants ---';
  foreach v_fn in array array[
    'normalize_ph_mobile(text)', 'my_verified_phone()', 'pairing_invite_ttl()',
    'bump_pairing_signals(uuid)', 'bump_pairing_signal(uuid)', 'is_account_active(uuid)',
    'invite_companion(text)', 'respond_to_pairing(uuid,pairing_status)',
    'set_pairing_status(uuid,pairing_status)', 'my_pairings()', 'accept_pairing(uuid)',
    'decline_pairing(uuid)', 'mark_notices_read(uuid[])', 'leave_pairing(uuid)', 'record_sync()',
    'dose_notice_base(dose_events,medications)', 'issue_companion_alert(uuid,integer,boolean,timestamptz)',
    'late_notice_pairings(uuid)', 'dose_events_late_notice()', 'companion_will_hear_late(uuid)',
    'account_status_pairing_notices()', 'bump_signals_for_row()', 'companion_access_ok(uuid)',
    'companion_medicines(uuid)', 'companion_day_doses(uuid,timestamptz,timestamptz)']
  loop
    if has_function_privilege('anon', v_fn, 'execute') then
      raise exception 'FAIL D3: anon can execute %', v_fn;
    end if;
  end loop;
  foreach v_fn in array array[
    'issue_companion_alert(uuid,integer,boolean,timestamptz)', 'respond_to_pairing(uuid,pairing_status)',
    'companion_access_ok(uuid)', 'late_notice_pairings(uuid)', 'bump_pairing_signals(uuid)',
    'dose_notice_base(dose_events,medications)']
  loop
    if has_function_privilege('authenticated', v_fn, 'execute') then
      raise exception 'FAIL D3: authenticated can execute internal %', v_fn;
    end if;
  end loop;
  if not has_function_privilege('service_role', 'issue_companion_alert(uuid,integer,boolean,timestamptz)', 'execute') then
    raise exception 'FAIL D7: service_role cannot issue alerts';
  end if;
  if exists (select 1 from information_schema.role_table_grants
              where grantee = 'anon' and table_name in ('notices', 'pairing_signals', 'account_sync')) then
    raise exception 'FAIL D6: anon holds a grant on a new table';
  end if;
  raise notice 'PASS V14: no new function or table is open to anon; internals closed to clients';
  raise notice '--- companions part 2 passed ---';
end $$;

reset role;
