-- Medify — companion alerting scenario
--
-- Sets up the one situation the whole system exists for: a high-priority dose
-- that fell due an hour ago and was never confirmed, on an account with an
-- accepted companion who has a device registered.
--
-- Run after schema_verification.sql (which creates the two accounts), then run
-- a sweep and watch the alert dispatch:
--
--   npm run db:verify
--   docker exec -i supabase_db_Medify psql -U postgres -d postgres \
--     -f - < supabase/tests/alerting_scenario.sql
--   npm run dev --workspace server
--
-- Rosa is the primary user. Miguel is her companion.

\set ON_ERROR_STOP on
set client_min_messages to notice;
set timezone to 'Asia/Manila';

do $$
declare
  v_rosa   uuid := '11111111-1111-1111-1111-111111111111';
  v_miguel uuid := '22222222-2222-2222-2222-222222222222';
  v_med    uuid;
  v_dose   uuid;
begin
  -- Miguel accepts Rosa's invitation. Pairing is initiated by the primary user
  -- and requires the companion's acceptance (FR-22, FR-23).
  delete from pairings where primary_user_id = v_rosa;
  insert into pairings (primary_user_id, companion_id, invited_email, status,
                        invited_at, responded_at)
  values (v_rosa, v_miguel, 'miguel@example.com', 'active', now(), now());

  -- Miguel has an Android device, which is where the alert lands. Rosa has one
  -- too, so the test can show the alert does not go to her.
  delete from devices where account_id in (v_rosa, v_miguel);
  insert into devices (account_id, fcm_token, platform, last_synced_at) values
    (v_miguel, 'demo-token-miguel', 'android', now()),
    (v_rosa,   'demo-token-rosa',   'android', now() - interval '3 hours');

  -- A high-priority medication: 15-minute grace period.
  select id into v_med from medications
    where owner_id = v_rosa and priority = 'high' and not is_as_needed
    order by created_at limit 1;

  if v_med is null then
    raise exception 'no high-priority medication found - run schema_verification.sql first';
  end if;

  -- A dose that fell due an hour ago and was never confirmed. Its grace period
  -- elapsed 45 minutes ago, so stage 1 is owed immediately and stage 2 becomes
  -- owed 15 minutes from now.
  insert into dose_events (medication_id, owner_id, scheduled_for, schedule_kind, status)
  values (v_med, v_rosa, now() - interval '1 hour', 'clock', 'pending')
  on conflict (medication_id, scheduled_for) do nothing
  returning id into v_dose;

  if v_dose is null then
    select id into v_dose from dose_events
      where medication_id = v_med and status = 'pending'
        and scheduled_for < now() - interval '30 minutes'
      order by scheduled_for limit 1;
  end if;

  -- Clear any prior dispatch so the scenario can be re-run.
  delete from alerts where dose_event_id = v_dose;
  delete from notification_dispatches where dose_event_id = v_dose;

  raise notice 'Scenario ready.';
  raise notice '  Primary user : Rosa (%)', v_rosa;
  raise notice '  Companion    : Miguel (%), token demo-token-miguel', v_miguel;
  raise notice '  Overdue dose : % — due 1 hour ago, high priority', v_dose;
  raise notice '  Expect stage 1 on the next sweep, stage 2 an hour after that.';
end
$$;
