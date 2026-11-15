-- Medify — retention verification, part 2 (iteration 12: R3-R6; FR-05a, FR-06)
--
-- When a deactivated account may be purged, the purge itself, time zones, and the deletion
-- purge through the shared erasure. Runs in the same session as part 1, straight after it, and
-- uses its helpers and users (Uma, Vic, Wes, Xia admin, Yan, Zed). Every check raises on failure.
--
-- Local development only: this script deletes users. Never run it against a hosted database.

-- ---------------------------------------------------------------------------
-- R3. No purge without an accepted warning, 30 days, the stated day and a full year
-- ---------------------------------------------------------------------------
do $$
declare
  v_uma  uuid := 'f0000000-0000-4000-8000-000000000001';
  v_xia  uuid := 'f0000000-0000-4000-8000-000000000004';
  v_yan  uuid := 'f0000000-0000-4000-8000-000000000005';
  v_zed  uuid := 'f0000000-0000-4000-8000-000000000006';
  v_keep account_purge_warnings;
begin
  raise notice '--- R3 when a purge is due ---';
  perform pg_temp.expect('R3 warned today: not due', pg_temp.due_purges(), '');
  perform pg_temp.expect('R3 warned today: not purged', purge_deactivated_account(v_uma) ->> 'reason', 'not_due');
  perform pg_temp.expect('R3 a far-future p_now is clamped',
    purge_deactivated_account(v_uma, now() + interval '2 years') ->> 'reason', 'not_due');
  perform pg_temp.expect('R3 the deletion purge does not take a deactivated account',
    purge_account(v_uma) ->> 'reason', 'not_due');

  -- 40 days later: a year and 20 days deactivated, warned 40 days ago, stated day 9 days ago.
  perform pg_temp.age(v_uma, interval '40 days');
  perform pg_temp.expect('R3 due after the year, the warning and the stated day', pg_temp.due_purges(), '1');
  select * into v_keep from account_purge_warnings where account_id = v_uma;

  update account_purge_warnings set sent_at = null, gateway_ref = null where account_id = v_uma;
  perform pg_temp.expect('R3 a warning the gateway never accepted: not due', pg_temp.due_purges(), '');
  perform pg_temp.expect('R3 ... and not purged', purge_deactivated_account(v_uma) ->> 'reason', 'not_due');

  update account_purge_warnings set claimed_at = now() - interval '30 days', sent_at = now() - interval '29 days 23 hours'
   where account_id = v_uma;
  perform pg_temp.expect('R3 warned 29 days 23 hours ago: not purged', purge_deactivated_account(v_uma) ->> 'reason', 'not_due');

  update account_purge_warnings set claimed_at = v_keep.claimed_at, sent_at = v_keep.sent_at,
         purge_not_before = now() + interval '1 hour' where account_id = v_uma;
  perform pg_temp.expect('R3 the stated day is not over: not purged', purge_deactivated_account(v_uma) ->> 'reason', 'not_due');

  update account_purge_warnings set purge_not_before = v_keep.purge_not_before where account_id = v_uma;
  update account_status set deactivated_at = now() - interval '1 year' + interval '1 hour' where account_id = v_uma;
  update account_purge_warnings set deactivated_at = now() - interval '1 year' + interval '1 hour' where account_id = v_uma;
  perform pg_temp.expect('R3 an hour short of a year: not purged', purge_deactivated_account(v_uma) ->> 'reason', 'not_due');

  -- Signing in and reactivating starts everything again: the old warning no longer counts.
  update account_status set deactivated_at = v_keep.deactivated_at where account_id = v_uma;
  update account_purge_warnings set deactivated_at = v_keep.deactivated_at where account_id = v_uma;
  perform pg_temp.expect('R3 due again before the sign-in', pg_temp.due_purges(), '1');
  perform pg_temp.act_as(v_uma);
  perform reactivate_my_account();
  reset role;
  perform pg_temp.expect('R3 a reactivated account is not purged', purge_deactivated_account(v_uma) ->> 'reason', 'not_due');
  perform pg_temp.act_as(v_uma);
  perform deactivate_my_account();
  reset role;
  perform pg_temp.expect('R3 deactivated again: the old warning does not count', pg_temp.due_purges(), '');
  perform pg_temp.expect('R3 ... not purged', purge_deactivated_account(v_uma) ->> 'reason', 'not_due');
  perform pg_temp.expect('R3 ... and no new warning for a year', claim_purge_warning(v_uma) ->> 'reason', 'not_due');
  perform pg_temp.expect('R3 Uma is still here', (select count(*) from auth.users where id = v_uma)::text, '1');
  update account_status set deactivated_at = v_keep.deactivated_at where account_id = v_uma;

  -- An administrator and an administrator's deactivation, each with an old accepted warning.
  update account_status set deactivated_at = now() - interval '2 years' where account_id = v_xia;
  insert into account_purge_warnings (account_id, deactivated_at, keep_until, purge_not_before, claimed_at, sent_at)
  select v_xia, deactivated_at, current_date - 300, now() - interval '300 days', now() - interval '330 days', now() - interval '330 days'
    from account_status where account_id = v_xia;
  insert into account_purge_warnings (account_id, deactivated_at, keep_until, purge_not_before, claimed_at, sent_at)
  values (v_zed, now() - interval '2 years', current_date - 300, now() - interval '300 days', now() - interval '330 days', now() - interval '330 days');
  perform pg_temp.expect('R3 only Uma is due', pg_temp.due_purges(), '1');
  perform pg_temp.expect('R3 an administrator is never purged', purge_deactivated_account(v_xia) ->> 'reason', 'admin');
  perform pg_temp.expect('R3 an administrator''s deactivation is never purged',
    purge_deactivated_account(v_zed) ->> 'reason', 'not_due');
  perform pg_temp.expect('R3 Yan (no warning) is not purged', purge_deactivated_account(v_yan) ->> 'reason', 'not_due');
  begin
    perform find_due_deactivated_purges(now(), 0);
    raise exception 'FAIL R3: limit 0 accepted';
  exception when sqlstate 'MDV01' then
    raise notice 'PASS R3 limit 0 is refused';
  end;
  begin
    perform find_due_purge_warnings(now(), 101);
    raise exception 'FAIL R3: limit 101 accepted';
  exception when sqlstate 'MDV01' then
    raise notice 'PASS R3 limit 101 is refused';
  end;
end $$;

-- ---------------------------------------------------------------------------
-- R4. The purge: everything goes, both paired accounts are told, nothing identifies Uma
-- ---------------------------------------------------------------------------
do $$
declare
  v_uma uuid := 'f0000000-0000-4000-8000-000000000001';
  v_vic uuid := 'f0000000-0000-4000-8000-000000000002';
  v_wes uuid := 'f0000000-0000-4000-8000-000000000003';
  v_log bigint := (select count(*) from account_purge_log);
  r     jsonb;
begin
  raise notice '--- R4 the purge ---';
  r := purge_deactivated_account(v_uma);
  perform pg_temp.expect('R4 purged, two accounts told', r::text, '{"purged": true, "notified": 2}');
  perform pg_temp.expect('R4 no auth user', (select count(*) from auth.users where id = v_uma)::text, '0');
  perform pg_temp.expect('R4 no profile, status, warning, medicine or dose', (
    (select count(*) from profiles where id = v_uma) + (select count(*) from account_status where account_id = v_uma)
    + (select count(*) from account_purge_warnings where account_id = v_uma)
    + (select count(*) from medications where name = 'R1 Losartan')
    + (select count(*) from dose_events where owner_id = v_uma)
    + (select count(*) from pairings where primary_user_id = v_uma or companion_id = v_uma))::text, '0');
  perform pg_temp.expect('R4 her companion is told (pairing null)', (select count(*) from notices
    where recipient_id = v_vic and kind = 'primary_deleted' and pairing_id is null
      and payload ->> 'primary_name' = 'Uma Keep12')::text, '1');
  perform pg_temp.expect('R4 the person she looked out for is told (pairing null)', (select count(*) from notices
    where recipient_id = v_wes and kind = 'companion_deleted' and pairing_id is null
      and payload ->> 'companion_name' = 'Uma Keep12')::text, '1');
  perform pg_temp.expect('R4 purge log +1', ((select count(*) from account_purge_log) - v_log)::text, '1');
  perform pg_temp.expect('R4 with the reason and nothing else',
    (select reason from account_purge_log order by id desc limit 1), 'deactivated_one_year');
  perform pg_temp.expect('R4 a second call', purge_deactivated_account(v_uma) ->> 'reason', 'gone');
  perform pg_temp.expect('R4 nothing else is due', pg_temp.due_purges(), '');
end $$;

-- ---------------------------------------------------------------------------
-- R5. The stated day follows the account's time zone; one year decides when it is later
-- ---------------------------------------------------------------------------
do $$
declare
  v_yan  uuid := 'f0000000-0000-4000-8000-000000000005';
  v_warn account_purge_warnings;
  v_when timestamptz;
  r      jsonb;
begin
  raise notice '--- R5 time zones ---';
  -- The warning fell due an hour ago: 30 days from now is an hour later than the year, and decides.
  update profiles set timezone = 'Pacific/Kiritimati' where id = v_yan;
  update account_status set deactivated_at = now() - interval '1 year' + interval '30 days' - interval '1 hour'
   where account_id = v_yan;
  r := claim_purge_warning(v_yan);
  select * into v_warn from account_purge_warnings where account_id = v_yan;
  perform pg_temp.expect('R5 the day is the Kiritimati day (UTC+14)',
    r ->> 'keep_until', to_char(((now() + interval '30 days') at time zone 'Pacific/Kiritimati')::date, 'YYYY-MM-DD'));
  perform pg_temp.expect('R5 the last instant before the purge may start is still that local day',
    (((v_warn.purge_not_before - interval '1 microsecond') at time zone 'Pacific/Kiritimati')::date)::text,
    v_warn.keep_until::text);
  perform pg_temp.expect('R5 and the purge may start exactly at the next local midnight',
    to_char(v_warn.purge_not_before at time zone 'Pacific/Kiritimati', 'YYYY-MM-DD HH24:MI:SS'),
    to_char(v_warn.keep_until + 1, 'YYYY-MM-DD') || ' 00:00:00');

  -- A warning that is late by months (the server was off): 30 days from now still decide.
  delete from account_purge_warnings where account_id = v_yan;
  update profiles set timezone = 'America/Los_Angeles' where id = v_yan;
  update account_status set deactivated_at = now() - interval '3 years' where account_id = v_yan;
  r := claim_purge_warning(v_yan);
  perform pg_temp.expect('R5 a late warning still gives 30 days, in Los Angeles',
    r ->> 'keep_until', to_char(((now() + interval '30 days') at time zone 'America/Los_Angeles')::date, 'YYYY-MM-DD'));
  select deactivated_at into v_when from account_status where account_id = v_yan;
  perform record_purge_warning_sent(v_yan, v_when, 'ref-la');
  perform pg_temp.expect('R5 three years deactivated but warned today: not purged',
    purge_deactivated_account(v_yan) ->> 'reason', 'not_due');
end $$;

-- ---------------------------------------------------------------------------
-- R6. The deletion purge (FR-05) still works through the shared erasure; the periods are stored
-- ---------------------------------------------------------------------------
do $$
declare
  v_yan uuid := 'f0000000-0000-4000-8000-000000000005';
  v_log bigint := (select count(*) from account_purge_log);
begin
  raise notice '--- R6 the deletion purge and the periods ---';
  update account_status set state = 'deletion_requested', deletion_due_at = now() - interval '1 minute'
   where account_id = v_yan;
  perform pg_temp.expect('R6 a deletion request clears the deactivation date',
    (select deactivated_at::text from account_status where account_id = v_yan), null);
  perform pg_temp.expect('R6 the deactivated purge does not take it', purge_deactivated_account(v_yan) ->> 'reason', 'not_due');
  perform pg_temp.expect('R6 the deletion purge does', purge_account(v_yan)::text, '{"purged": true, "notified": 0}');
  perform pg_temp.expect('R6 logged as a deletion request',
    (select reason from account_purge_log order by id desc limit 1), 'deletion_request');
  perform pg_temp.expect('R6 purge log +1', ((select count(*) from account_purge_log) - v_log)::text, '1');
  perform pg_temp.expect('R6 the periods (NFR-31)',
    (select deactivated_purge_months || ' months, ' || purge_warning_days || ' days' from system_timing), '12 months, 30 days');

  delete from auth.users where id::text like 'f0000000-0000-4000-8000-00000000000%';
  raise notice '--- retention verification passed ---';
end $$;
