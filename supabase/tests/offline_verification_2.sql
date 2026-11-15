-- Medify — offline verification, part 2 (iteration 11: OF5-OF10)
--
-- Runs in the same session as part 1 (db:verify concatenates the files), so its users and
-- pg_temp helpers exist. Times are relative to now(); each block is one transaction.

-- ---------------------------------------------------------------------------
-- OF5. Time bounds
-- ---------------------------------------------------------------------------
do $$
declare
  v_med uuid := pg_temp.med('OF5 Med');
  v_open uuid := pg_temp.dose(v_med, now() - interval '20 minutes');
  v_future uuid := pg_temp.dose(v_med, now() + interval '2 hours');
  v_med2 uuid := pg_temp.med('OF5 Two');
  v_first uuid := pg_temp.dose(v_med2, now() - interval '3 hours');
  v_second uuid := pg_temp.dose(v_med2, now() - interval '1 hour');
begin
  raise notice '--- OF5 time bounds ---';
  perform pg_temp.act_as(pg_temp.q());
  perform pg_temp.expect_error(pg_temp.act_sql(v_open, 'confirm', now(), now() - interval '2 minutes'),
    'MDT01', 'OF5 the phone clock went back between tap and send');
  perform pg_temp.expect_error(pg_temp.act_sql(v_open, 'confirm', now() - interval '73 hours', now()),
    'MDT01', 'OF5 older than offline_max_age_hours (72)');
  perform pg_temp.expect_error(pg_temp.act_sql(v_future, 'confirm', now(), now()),
    'MDN01', 'OF5 tapped before the dose opened');
  -- The first dose's late deadline is the second dose (one hour ago).
  perform pg_temp.expect_error(pg_temp.act_sql(v_first, 'confirm', now(), now()),
    'MDL01', 'OF5 tapped after the late deadline');
  perform pg_temp.expect_error(pg_temp.act_sql(v_first, 'confirm', now() - interval '59 minutes', now()),
    'MDL01', 'OF5 one minute after the late deadline');
  reset role;
  if exists (select 1 from dose_events where medication_id in (v_med, v_med2) and status <> 'pending') then
    raise exception 'FAIL OF5: a refused action changed a dose';
  end if;
  raise notice 'PASS OF5 refusals change nothing';
end $$;

-- ---------------------------------------------------------------------------
-- OF6. In time, but it reaches the server after the alert; OF7. late after the alert
-- ---------------------------------------------------------------------------
do $$
declare
  v_rey uuid := 'dddddddd-0000-4000-8000-000000000002';
  v_med uuid := pg_temp.med('OF6 High', 'high');
  v_dose uuid := pg_temp.dose(v_med, now() - interval '40 minutes');   -- grace ended 25 min ago
  v_med2 uuid := pg_temp.med('OF7 Med');
  v_late uuid := pg_temp.dose(v_med2, now() - interval '3 hours');      -- grace ended 2.5 h ago
  v_plain uuid := pg_temp.dose(pg_temp.med('OF7 Plain'), now() - interval '10 minutes');
  r jsonb; d dose_events; n jsonb;
begin
  raise notice '--- OF6 in time after the alert, OF7 late after the alert ---';
  -- The scheduler: an unverified alert at grace end, then missed.
  r := issue_companion_alert(v_dose, 1, true);
  if not (r ->> 'issued')::boolean then raise exception 'FAIL OF6 setup: %', r; end if;
  update dose_events set status = 'missed' where id = v_dose;

  -- Tapped 35 minutes ago (10 minutes before grace ended); the phone was offline until now.
  perform pg_temp.act('dddddddd-1111-4000-8000-000000000006', v_dose, 'confirm', interval '35 minutes');
  select * into d from dose_events where id = v_dose;
  if d.status <> 'confirmed' or d.confirmed_late or d.confirmed_at <> now() - interval '35 minutes'
     or d.missed_at is null then
    raise exception 'FAIL OF6: stored %', to_jsonb(d);
  end if;
  if not exists (select 1 from dose_status_history h where h.dose_event_id = v_dose
                  and h.old_status = 'missed' and h.new_status = 'confirmed')
     or (select count(*) from alerts where dose_event_id = v_dose) <> 1 then
    raise exception 'FAIL OF6: history or alert';
  end if;
  raise notice 'PASS OF6 confirmed on time at the tap; missed stays in history; the alert is kept';
  select payload into n from notices
   where dose_event_id = v_dose and kind = 'dose_confirmed_late' and recipient_id = v_rey;
  if pg_temp.late_notices(v_dose) <> 1 or n is null or not (n ->> 'recorded_offline')::boolean
     or (n ->> 'late')::boolean or not pg_temp.same((n ->> 'confirmed_at')::timestamptz, d.confirmed_at)
     or not pg_temp.same((n ->> 'received_at')::timestamptz, now()) then
    raise exception 'FAIL OF6: follow-up notice %', n;
  end if;
  raise notice 'PASS OF6 the alerted companion is told: confirmed at the tap, recorded offline, received now';

  r := issue_companion_alert(v_late, 1, true);
  update dose_events set status = 'missed' where id = v_late;
  perform pg_temp.act('dddddddd-1111-4000-8000-000000000007', v_late, 'confirm', interval '2 hours');
  select * into d from dose_events where id = v_late;
  if d.status <> 'confirmed' or not d.confirmed_late or d.confirmed_at <> now() - interval '2 hours'
     or pg_temp.late_notices(v_late) <> 1
     or not (select (payload ->> 'late')::boolean from notices
              where dose_event_id = v_late and kind = 'dose_confirmed_late') then
    raise exception 'FAIL OF7: stored %', to_jsonb(d);
  end if;
  raise notice 'PASS OF7 tapped after grace: confirmed late at the tap, the companion is told';

  -- An online on-time confirmation of a dose nobody was alerted about sends no notice.
  perform pg_temp.act(gen_random_uuid(), v_plain, 'confirm', interval '0', interval '0');
  if (select status from dose_events where id = v_plain) <> 'confirmed' or pg_temp.late_notices(v_plain) <> 0 then
    raise exception 'FAIL OF7: a notice without an alert';
  end if;
  raise notice 'PASS OF7 a confirmation nobody was alerted about sends no notice';
end $$;

-- ---------------------------------------------------------------------------
-- OF8. The guard at the tap's time, both ways
-- ---------------------------------------------------------------------------
do $$
declare
  v_med uuid := pg_temp.med('OF8 Forward');
  v_a uuid := pg_temp.dose(v_med, now() - interval '3 hours');   -- gap 2 h -> guard 1 h
  v_b uuid := pg_temp.dose(v_med, now() - interval '1 hour');
  v_med2 uuid := pg_temp.med('OF8 Back');
  v_c uuid := pg_temp.dose(v_med2, now() - interval '3 hours');
  v_d uuid := pg_temp.dose(v_med2, now() - interval '1 hour');
begin
  raise notice '--- OF8 guard ---';
  perform pg_temp.act(gen_random_uuid(), v_a, 'confirm', interval '170 minutes');  -- guard to now - 110 min
  perform pg_temp.act_as(pg_temp.q());
  perform pg_temp.expect_error(pg_temp.act_sql(v_b, 'confirm', now() - interval '115 minutes', now()),
    'MDG01', 'OF8 inside an earlier confirmation''s guard');
  perform pg_temp.expect_error(pg_temp.act_sql(v_b, 'skip', now() - interval '115 minutes', now()),
    'MDG01', 'OF8 a skip inside the guard');
  reset role;
  perform pg_temp.act(gen_random_uuid(), v_b, 'confirm', interval '100 minutes');
  if (select status from dose_events where id = v_b) <> 'confirmed' then
    raise exception 'FAIL OF8: confirm after the guard';
  end if;
  raise notice 'PASS OF8 after the guard ends the next dose confirms';

  -- The later dose reached the server first; the earlier tap's own guard covers it.
  perform pg_temp.act(gen_random_uuid(), v_d, 'confirm', interval '110 minutes');
  perform pg_temp.act_as(pg_temp.q());
  perform pg_temp.expect_error(pg_temp.act_sql(v_c, 'confirm', now() - interval '160 minutes', now()),
    'MDG01', 'OF8 a later confirmation inside this tap''s guard');
  reset role;
end $$;

-- ---------------------------------------------------------------------------
-- OF9. Skip at the tap's time
-- ---------------------------------------------------------------------------
do $$
declare
  v_med uuid := pg_temp.med('OF9 Med');
  v_due uuid := pg_temp.dose(v_med, now() - interval '10 minutes');
  v_med2 uuid := pg_temp.med('OF9 High', 'high');
  v_missed uuid := pg_temp.dose(v_med2, now() - interval '40 minutes');
  v_med3 uuid := pg_temp.med('OF9 Late', 'high');
  v_gone uuid := pg_temp.dose(v_med3, now() - interval '40 minutes');
  d dose_events;
begin
  raise notice '--- OF9 skip ---';
  perform pg_temp.act(gen_random_uuid(), v_due, 'skip', interval '5 minutes');
  select * into d from dose_events where id = v_due;
  if d.status <> 'skipped' or d.skipped_at <> now() - interval '5 minutes' then
    raise exception 'FAIL OF9: stored %', to_jsonb(d);
  end if;
  raise notice 'PASS OF9 skipped at the tap';

  perform issue_companion_alert(v_missed, 1, true);
  update dose_events set status = 'missed' where id in (v_missed, v_gone);
  perform pg_temp.act(gen_random_uuid(), v_missed, 'skip', interval '30 minutes');
  if (select status from dose_events where id = v_missed) <> 'skipped' or pg_temp.late_notices(v_missed) <> 0 then
    raise exception 'FAIL OF9: a skip made while due, arriving after the alert';
  end if;
  raise notice 'PASS OF9 a skip made while due is recorded after the alert; no notice to the companion';
  perform pg_temp.act_as(pg_temp.q());
  perform pg_temp.expect_error(pg_temp.act_sql(v_gone, 'skip', now() - interval '20 minutes', now()),
    'MDS01', 'OF9 a skip tapped after grace');
  perform pg_temp.expect_error(pg_temp.act_sql(v_due, 'confirm', now(), now()),
    'MDS01', 'OF9 confirming a dose skipped elsewhere');
  reset role;
end $$;

-- ---------------------------------------------------------------------------
-- OF10. Stopped, changed on another device, replay after Undo
-- ---------------------------------------------------------------------------
do $$
declare
  v_med uuid := pg_temp.med('OF10 Stopped', 'high');
  v_kept uuid := pg_temp.dose(v_med, now() - interval '40 minutes');
  v_med2 uuid := pg_temp.med('OF10 Undo');
  v_undone uuid := pg_temp.dose(v_med2, now() - interval '20 minutes');
  v_med3 uuid := pg_temp.med('OF10 Replay');
  v_replay uuid := pg_temp.dose(v_med3, now() - interval '20 minutes');
  v_req uuid := 'dddddddd-1111-4000-8000-000000000010';
  r jsonb;
begin
  raise notice '--- OF10 stopped, conflict, replay after Undo ---';
  update dose_events set status = 'missed' where id = v_kept;
  perform pg_temp.act_as(pg_temp.q());
  perform stop_medicine(v_med);
  perform pg_temp.expect_error(pg_temp.act_sql(v_kept, 'confirm', now(), now()),
    'MDO02', 'OF10 tapped after the medicine was stopped');
  reset role;
  perform pg_temp.act(gen_random_uuid(), v_kept, 'confirm', interval '30 minutes');
  if (select status from dose_events where id = v_kept) <> 'confirmed' then
    raise exception 'FAIL OF10: a dose taken before the stop';
  end if;
  raise notice 'PASS OF10 a dose tapped before the stop is still recorded';

  perform pg_temp.act_as(pg_temp.q());
  perform confirm_dose(v_undone);
  perform withdraw_dose(v_undone);
  perform pg_temp.expect_error(pg_temp.act_sql(v_undone, 'confirm', now() - interval '10 minutes', now()),
    'MDT02', 'OF10 an Undo on another device after the phone''s tap');

  r := record_dose_action(v_req, v_replay, 'confirm', now(), now(), pg_temp.q());
  perform withdraw_dose(v_replay);
  r := record_dose_action(v_req, v_replay, 'confirm', now(), now(), pg_temp.q());
  reset role;
  if not (r ->> 'replayed')::boolean or (select status from dose_events where id = v_replay) <> 'pending' then
    raise exception 'FAIL OF10: replay after Undo gave % / %', r,
      (select status from dose_events where id = v_replay);
  end if;
  raise notice 'PASS OF10 a resend after Undo is a replay and never confirms again';
end $$;

delete from auth.users where id in (
  'dddddddd-0000-4000-8000-000000000001', 'dddddddd-0000-4000-8000-000000000002',
  'dddddddd-0000-4000-8000-000000000003');
