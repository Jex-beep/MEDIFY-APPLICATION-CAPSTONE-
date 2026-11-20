-- Medify — text message verification, part 2 (iteration 13: S4-S6)
--
-- Runs straight after sms_verification_1.sql in the same session (its helpers and users).

-- ---------------------------------------------------------------------------
-- S4. At hand-off: what goes, and what is cancelled (D5)
-- ---------------------------------------------------------------------------
do $$
declare
  v_med uuid := pg_temp.med(pg_temp.ada(), 'S4 Med', 'high');
  v_ok uuid; v_done uuid; v_alert uuid; v_paused uuid; v_cal uuid;
  b jsonb; x jsonb; v_pair uuid;
begin
  raise notice '--- S4 checks at hand-off ---';
  -- Everything this file queued in S2 and S3 is handed over or cancelled first.
  perform pg_temp.batch();

  v_ok := pg_temp.dose(v_med, now() - interval '5 minutes');
  perform pg_temp.prompt(v_ok);
  v_done := pg_temp.dose(pg_temp.med(pg_temp.ada(), 'S4 Done'), now() - interval '5 minutes');
  perform pg_temp.prompt(v_done);
  perform pg_temp.confirm(v_done);

  v_alert := pg_temp.dose(pg_temp.med(pg_temp.ada(), 'S4 Alert', 'high'), now() - interval '30 minutes');
  perform issue_companion_alert(v_alert, 1, false, now());
  perform pg_temp.confirm(v_alert);

  v_cal := pg_temp.dose(pg_temp.med(pg_temp.cal(), 'S4 Cal'), now() - interval '5 minutes');
  insert into sms_messages (kind, recipient_id, dose_event_id, due_at)
  values ('due_prompt', pg_temp.cal(), v_cal, now() - interval '5 minutes');

  b := pg_temp.batch();

  x := pg_temp.in_batch(b, pg_temp.sms_for(v_ok, 'due_prompt'));
  perform pg_temp.expect('S4 a due prompt is handed over', (x is not null)::text, 'true');
  perform pg_temp.expect('S4 to the current number', x->>'phone', '639170009701');
  perform pg_temp.expect('S4 with the dose facts', x->'payload'->>'medication_name', 'S4 Med');
  perform pg_temp.expect('S4 in the owner''s time zone',
    x->>'timezone', (select timezone from profiles where id = pg_temp.ada()));
  perform pg_temp.expect('S4 first attempt, now sending',
    (x->>'attempt') || ' ' || pg_temp.st(pg_temp.sms_for(v_ok, 'due_prompt')), '1 sending');
  perform pg_temp.expect('S4 a prompt for a dose confirmed since is cancelled',
    pg_temp.st(pg_temp.sms_for(v_done, 'due_prompt')), 'cancelled:resolved');
  perform pg_temp.expect('S4 an alert for a dose confirmed since is cancelled',
    pg_temp.st(pg_temp.sms_for(v_alert, 'companion_alert')), 'cancelled:resolved');
  perform pg_temp.expect('S4 no text without a number',
    pg_temp.st(pg_temp.sms_for(v_cal, 'due_prompt')), 'cancelled:no_phone');
  perform pg_temp.expect('S4 the follow-up waited for its alert text',
    pg_temp.st(pg_temp.sms_for(v_alert, 'alert_followup')), 'queued');
  b := pg_temp.batch();
  perform pg_temp.expect('S4 a follow-up to an alert that was never texted is cancelled',
    pg_temp.st(pg_temp.sms_for(v_alert, 'alert_followup')), 'cancelled:alert_not_texted');
  perform pg_temp.expect('S4 a text being sent is not taken again at once',
    (pg_temp.in_batch(b, pg_temp.sms_for(v_ok, 'due_prompt')) is null)::text, 'true');

  v_paused := pg_temp.dose(pg_temp.med(pg_temp.ada(), 'S4 Paused', 'high'), now() - interval '30 minutes');
  perform issue_companion_alert(v_paused, 1, true, now());
  select id into v_pair from pairings where primary_user_id = pg_temp.ada();
  update pairings set status = 'paused' where id = v_pair;
  b := pg_temp.batch();
  update pairings set status = 'active' where id = v_pair;
  perform pg_temp.expect('S4 an alert for a pairing paused since is cancelled (NFR-18)',
    pg_temp.st(pg_temp.sms_for(v_paused, 'companion_alert')), 'cancelled:pairing_ended');

  -- An alert text more than the escalation interval late (a server that was stopped) is stale.
  v_paused := pg_temp.dose(pg_temp.med(pg_temp.ada(), 'S4 Stale', 'high'), now() - interval '3 hours');
  perform issue_companion_alert(v_paused, 1, false, now());
  perform pg_temp.batch();
  perform pg_temp.expect('S4 an alert text over an hour late is not sent',
    pg_temp.st(pg_temp.sms_for(v_paused, 'companion_alert')), 'cancelled:stale');
  v_paused := pg_temp.dose(pg_temp.med(pg_temp.ada(), 'S4 Fresh', 'high'), now() - interval '74 minutes');
  perform issue_companion_alert(v_paused, 1, false, now());
  b := pg_temp.batch();
  perform pg_temp.expect('S4 one 59 minutes late still goes',
    (pg_temp.in_batch(b, pg_temp.sms_for(v_paused, 'companion_alert')) is not null)::text, 'true');
end $$;

-- ---------------------------------------------------------------------------
-- S5. The follow-up after an alert text (FR-30c, C89), and FR-06
-- ---------------------------------------------------------------------------
do $$
declare
  v_a uuid; v_b uuid; v_c uuid;
  b jsonb; x jsonb; v_id uuid; v_notice uuid;
begin
  raise notice '--- S5 follow-up order and FR-06 ---';
  v_a := pg_temp.dose(pg_temp.med(pg_temp.ada(), 'S5 Accepted', 'high'), now() - interval '30 minutes');
  perform issue_companion_alert(v_a, 1, false, now());
  v_b := pg_temp.dose(pg_temp.med(pg_temp.ada(), 'S5 Refused', 'high'), now() - interval '30 minutes');
  perform issue_companion_alert(v_b, 1, false, now());
  b := pg_temp.batch();
  x := pg_temp.in_batch(b, pg_temp.sms_for(v_a, 'companion_alert'));
  perform pg_temp.expect('S5 the alert text goes to the companion', x->>'phone', '639170009702');
  perform pg_temp.expect('S5 with the FR-34 payload', x->'payload'->>'medication_name', 'S5 Accepted');
  perform pg_temp.expect('S5 and its notice kind', x->>'notice_kind', 'dose_not_confirmed');

  perform pg_temp.confirm(v_a);
  perform pg_temp.confirm(v_b);
  b := pg_temp.batch();
  perform pg_temp.expect('S5 no follow-up while its alert text is being sent',
    pg_temp.st(pg_temp.sms_for(v_a, 'alert_followup')) || ' ' || pg_temp.st(pg_temp.sms_for(v_b, 'alert_followup')),
    'queued queued');

  perform record_sms_result(pg_temp.sms_for(v_a, 'companion_alert'), 1, 'accepted', 'log', 'log-1');
  perform record_sms_result(pg_temp.sms_for(v_b, 'companion_alert'), 1, 'not_accepted', 'log');
  b := pg_temp.batch();
  x := pg_temp.in_batch(b, pg_temp.sms_for(v_a, 'alert_followup'));
  perform pg_temp.expect('S5 the follow-up goes after an accepted alert text', x->>'notice_kind', 'dose_confirmed_late');
  perform pg_temp.expect('S5 none after an alert text the gateway did not accept',
    pg_temp.st(pg_temp.sms_for(v_b, 'alert_followup')), 'cancelled:alert_not_texted');

  -- An alert is waiting when Ada deactivates; she then comes back, and Ben deactivates.
  v_c := pg_temp.dose(pg_temp.med(pg_temp.ada(), 'S5 Inactive', 'high'), now() - interval '30 minutes');
  perform issue_companion_alert(v_c, 1, false, now());
  update account_status set state = 'deactivated' where account_id = pg_temp.ada();
  select id into v_notice from notices where recipient_id = pg_temp.ben() and kind = 'primary_suspended'
   order by created_at desc limit 1;
  select id into v_id from sms_messages where notice_id = v_notice;
  perform pg_temp.expect('S5 FR-06: the companion''s notice is queued as a text',
    (select kind::text from sms_messages where id = v_id), 'pairing_notice');
  b := pg_temp.batch();
  perform pg_temp.expect('S5 FR-06 text handed over', (pg_temp.in_batch(b, v_id)->>'phone'), '639170009702');
  perform pg_temp.expect('S5 no alert text for a deactivated account',
    pg_temp.st(pg_temp.sms_for(v_c, 'companion_alert')), 'cancelled:owner_inactive');

  update account_status set state = 'active' where account_id = pg_temp.ada();
  update account_status set state = 'deactivated' where account_id = pg_temp.ben();
  b := pg_temp.batch();
  perform pg_temp.expect('S5 no text to a deactivated recipient',
    (select pg_temp.st(s.id) from sms_messages s join notices n on n.id = s.notice_id
      where n.recipient_id = pg_temp.ben() and n.kind = 'primary_resumed' order by n.created_at desc limit 1),
    'cancelled:recipient_inactive');
  perform pg_temp.expect('S5 the primary user is told by text that the companion stopped',
    (select (pg_temp.in_batch(b, s.id) is not null)::text from sms_messages s join notices n on n.id = s.notice_id
      where n.recipient_id = pg_temp.ada() and n.kind = 'companion_suspended' order by n.created_at desc limit 1),
    'true');
  update account_status set state = 'active' where account_id = pg_temp.ben();
end $$;

-- ---------------------------------------------------------------------------
-- S6. Recording the gateway's answer (D6), retries, a stuck pass, timing (D7)
-- ---------------------------------------------------------------------------
do $$
declare
  v_med uuid := pg_temp.med(pg_temp.ada(), 'S6 Med');
  v_id uuid; v_stuck uuid; v_done uuid;
  b jsonb; r jsonb;
begin
  raise notice '--- S6 recording answers ---';
  perform pg_temp.batch();
  perform pg_temp.prompt(pg_temp.dose(v_med, now() - interval '6 minutes'));
  select id into v_id from sms_messages where kind = 'due_prompt'
     and dose_event_id in (select id from dose_events where medication_id = v_med);
  b := pg_temp.batch();
  perform pg_temp.expect('S6 an answer for another attempt is stale',
    record_sms_result(v_id, 2, 'accepted', 'log')->>'reason', 'stale');
  perform pg_temp.expect_error(format('select record_sms_result(%L::uuid, 1, %L, %L)', v_id, 'delivered', 'log'),
    'MDV01', 'S6 an unknown outcome is refused');
  r := record_sms_result(v_id, 1, 'error', 'log', null, repeat('x', 500));
  perform pg_temp.expect('S6 an error queues it again', r->>'status', 'queued');
  perform pg_temp.expect('S6 the error is kept, cut to 200',
    (select length(last_error)::text || ' ' || (handed_off_at is null)::text from sms_messages where id = v_id), '200 true');
  b := pg_temp.batch();
  perform pg_temp.expect('S6 the next pass tries again', pg_temp.in_batch(b, v_id)->>'attempt', '2');
  update sms_messages set attempts = 5 where id = v_id;
  perform pg_temp.expect('S6 the fifth error is final',
    record_sms_result(v_id, 5, 'error', 'log', null, 'timeout')->>'status', 'failed');

  perform pg_temp.prompt(pg_temp.dose(v_med, now() - interval '4 minutes'));
  select id into v_stuck from sms_messages where kind = 'due_prompt' and status = 'queued'
     and dose_event_id in (select id from dose_events where medication_id = v_med);
  b := pg_temp.batch();
  update sms_messages set claimed_at = now() - interval '6 minutes' where id = v_stuck;
  b := pg_temp.batch();
  perform pg_temp.expect('S6 a text stuck in a dead pass is taken again after 5 minutes',
    pg_temp.in_batch(b, v_stuck)->>'attempt', '2');
  perform pg_temp.expect('S6 accepted',
    record_sms_result(v_stuck, 2, 'accepted', 'log', 'ref-1', null, now() + interval '1 day')->>'status', 'accepted');
  perform pg_temp.expect('S6 the hand-off time is never in the future',
    (select (handed_off_at = now())::text || ' ' || gateway_ref from sms_messages where id = v_stuck), 'true ref-1');
  perform pg_temp.expect('S6 the timing view gives the seconds from the scheduled time',
    (select seconds_to_hand_off::text from v_sms_timing where id = v_stuck), '240.0');
  perform pg_temp.expect('S6 an answer after it was recorded is stale',
    record_sms_result(v_stuck, 2, 'not_accepted', 'log')->>'reason', 'stale');

  perform pg_temp.prompt(pg_temp.dose(v_med, now() - interval '3 minutes'));
  select id into v_done from sms_messages where kind = 'due_prompt' and status = 'queued'
     and dose_event_id in (select id from dose_events where medication_id = v_med);
  perform pg_temp.batch();
  update sms_messages set attempts = 5, claimed_at = now() - interval '6 minutes' where id = v_done;
  perform pg_temp.batch();
  perform pg_temp.expect('S6 a fifth stuck attempt is given up visibly',
    (select status::text || ' ' || last_error from sms_messages where id = v_done), 'failed no answer recorded');
  perform pg_temp.expect('S6 not-accepted is recorded with its hand-off time',
    (select count(*)::text from sms_messages where recipient_id::text like 'ab000000-%'
       and status = 'not_accepted' and handed_off_at is null), '0');
end $$;

delete from auth.users where id::text like 'ab000000-0000-4000-8000-00000000000%';
do $$ begin
  perform pg_temp.expect('S6 the ledger goes with the accounts',
    (select count(*)::text from sms_messages where recipient_id::text like 'ab000000-%'), '0');
  raise notice 'sms verification passed';
end $$;
