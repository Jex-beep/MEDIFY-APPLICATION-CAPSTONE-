-- Medify — record verification, part 1 (iteration 6: R1-R4)
--
-- The outcome table and its parity with v_day_doses.card_state, exclusions, timezone
-- independence and the 157 counts. Every check raises on failure. Uses its own fixed users,
-- deleted and recreated on each run (part 2 reuses them):
--   bbbbbbbb-...-0001 Rex   +639170009201  primary user, Asia/Manila
--   bbbbbbbb-...-0002 Joy   +639170009202  Rex's companion (active pairing)
--   bbbbbbbb-...-0003 Sam2  +639170009203  a stranger

set timezone to 'UTC';

delete from auth.users where id in (
  'bbbbbbbb-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002',
  'bbbbbbbb-0000-4000-8000-000000000003');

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

create function pg_temp.mk_med(p_owner uuid, p_name text, p_priority priority_level default 'high')
returns uuid language sql as $$
  insert into medications (owner_id, name, dosage, form, regimen_type, priority, meal_requirement,
                           starts_on, regimen_effective_from)
  values (p_owner, p_name, '1 mg', 'tablet', 'daily', p_priority, 'none',
          current_date - 400, now() - interval '400 days')
  returning id;
$$;

-- A dose in any state, inserted as postgres. Confirmed 3 min after, skipped 2 min after.
create function pg_temp.dose(p_med uuid, p_at timestamptz, p_status dose_status default 'missed',
                             p_late boolean default false, p_withdrawn timestamptz default null,
                             p_window time_window default null)
returns uuid language sql as $$
  insert into dose_events (medication_id, owner_id, scheduled_for, window_ends_at, schedule_kind,
                           window_name, status, confirmed_at, skipped_at, confirmed_late, withdrawn_at)
  values (p_med, '00000000-0000-0000-0000-000000000000', p_at,
          case when p_window is not null then p_at + interval '5 hours' end,
          case when p_window is not null then 'window' else 'clock' end::schedule_kind,
          p_window, p_status,
          case when p_status = 'confirmed' then p_at + interval '3 minutes' end,
          case when p_status = 'skipped' then p_at + interval '2 minutes' end,
          p_late, p_withdrawn)
  returning id;
$$;

create function pg_temp.oc(p_id uuid, p_now timestamptz) returns text language sql as $$
  select dose_outcome(d, p_now) from dose_events d where d.id = p_id;
$$;

create function pg_temp.expect(p_label text, p_got text, p_want text)
returns void language plpgsql as $$
begin
  if p_got is distinct from p_want then
    raise exception 'FAIL %: got % expected %', p_label, p_got, p_want;
  end if;
  raise notice 'PASS %', p_label;
end $$;

-- ---------------------------------------------------------------------------
-- Fixtures: Rex, Joy as Rex's active companion, Sam2
-- ---------------------------------------------------------------------------
do $$
begin
  perform pg_temp.mk_user('bbbbbbbb-0000-4000-8000-000000000001', '639170009201', 'Rex');
  perform pg_temp.mk_user('bbbbbbbb-0000-4000-8000-000000000002', '639170009202', 'Joy');
  perform pg_temp.mk_user('bbbbbbbb-0000-4000-8000-000000000003', '639170009203', 'Sam2');
  with p as (
    insert into pairings (primary_user_id, companion_id, invited_phone, status, responded_at, active_since)
    values ('bbbbbbbb-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002',
            '+639170009202', 'active', now() - interval '1 day', now() - interval '1 day')
    returning id, primary_user_id, companion_id)
  insert into pairing_signals (pairing_id, primary_user_id, companion_id)
  select id, primary_user_id, companion_id from p;
end $$;

-- ---------------------------------------------------------------------------
-- R1. The outcome table (the same cases as src/domain/record-outcome.test.ts) and parity
-- ---------------------------------------------------------------------------
do $$
declare
  v_rex uuid := 'bbbbbbbb-0000-4000-8000-000000000001';
  t     timestamptz := '2026-05-06 10:00+08';   -- a Wednesday, Manila
  v_bad int;
begin
  raise notice '--- R1 outcomes ---';
  perform pg_temp.expect('R1 confirmed', pg_temp.oc(pg_temp.dose(pg_temp.mk_med(v_rex, 'R1 a'), t - interval '5 days', 'confirmed'), t), 'on_time');
  perform pg_temp.expect('R1 confirmed late', pg_temp.oc(pg_temp.dose(pg_temp.mk_med(v_rex, 'R1 b'), t - interval '5 days', 'confirmed', true), t), 'late');
  perform pg_temp.expect('R1 skipped', pg_temp.oc(pg_temp.dose(pg_temp.mk_med(v_rex, 'R1 c'), t - interval '5 days', 'skipped'), t), 'skipped');
  perform pg_temp.expect('R1 missed', pg_temp.oc(pg_temp.dose(pg_temp.mk_med(v_rex, 'R1 d'), t - interval '5 days', 'missed'), t), 'not_confirmed');
  perform pg_temp.expect('R1 pending before it opens', pg_temp.oc(pg_temp.dose(pg_temp.mk_med(v_rex, 'R1 e'), t + interval '2 hours', 'pending'), t), 'open');
  perform pg_temp.expect('R1 pending inside grace', pg_temp.oc(pg_temp.dose(pg_temp.mk_med(v_rex, 'R1 f'), t - interval '5 minutes', 'pending'), t), 'open');
  perform pg_temp.expect('R1 pending past grace', pg_temp.oc(pg_temp.dose(pg_temp.mk_med(v_rex, 'R1 g'), t - interval '1 hour', 'pending'), t), 'not_confirmed');
  -- Withdrawn at 09:36 for a 09:30 dose: its late deadline is local midnight, still ahead.
  perform pg_temp.expect('R1 withdrawn before its late deadline', pg_temp.oc(pg_temp.dose(pg_temp.mk_med(v_rex, 'R1 h'),
    t - interval '30 minutes', 'pending', false, t - interval '24 minutes'), t), 'open');
  perform pg_temp.expect('R1 withdrawn after its late deadline', pg_temp.oc(pg_temp.dose(pg_temp.mk_med(v_rex, 'R1 i'),
    t - interval '26 hours', 'pending', false, t - interval '25 hours'), t), 'not_confirmed');
  perform pg_temp.expect('R1 tomorrow''s pending', pg_temp.oc(pg_temp.dose(pg_temp.mk_med(v_rex, 'R1 j'), t + interval '1 day', 'pending'), t), 'open');

  -- Parity with Today: every Rex dose, at now(), maps the same as card_state.
  select count(*) into v_bad
    from v_day_doses v join dose_events d on d.id = v.id
   where v.owner_id = v_rex
     and dose_outcome(d, now()) <> case v.card_state
           when 'confirmed' then 'on_time' when 'loggedRecently' then 'on_time'
           when 'confirmedLate' then 'late' when 'skipped' then 'skipped'
           when 'notConfirmed' then 'not_confirmed' else 'open' end;
  if v_bad <> 0 then
    raise exception 'FAIL R1 parity: % dose(s) disagree with card_state', v_bad;
  end if;
  raise notice 'PASS R1 parity: dose_outcome agrees with v_day_doses.card_state for every Rex dose';
end $$;

-- ---------------------------------------------------------------------------
-- R4 fixture (the 157 numbers), week Mon 14 - Sun 20 Sep 2026, Manila:
--   Metformin 13 on time / 1 late / 0 skipped / 1 not confirmed (a withdrawn dose)
--   Amlodipine 6 on time / 0 late / 1 skipped / 1 not confirmed
-- ---------------------------------------------------------------------------
do $$
declare
  v_rex uuid := 'bbbbbbbb-0000-4000-8000-000000000001';
  v_met uuid;
  v_aml uuid;
  v_day date;
  i     int := 0;
begin
  v_met := pg_temp.mk_med(v_rex, 'Metformin');
  v_aml := pg_temp.mk_med(v_rex, 'Amlodipine', 'medium');
  for v_day in select generate_series(0, 6) + date '2026-09-14' loop
    perform pg_temp.dose(v_met, (v_day + time '08:00') at time zone 'Asia/Manila', 'confirmed');
    i := i + 1;
    if v_day < date '2026-09-20' then
      perform pg_temp.dose(v_met, (v_day + time '20:00') at time zone 'Asia/Manila', 'confirmed');
    end if;
    perform pg_temp.dose(v_aml, (v_day + time '09:00') at time zone 'Asia/Manila',
      (case when v_day = date '2026-09-20' then 'skipped' else 'confirmed' end)::dose_status);
  end loop;
  -- 7 + 6 = 13 Metformin on time; then one late, and one withdrawn and never re-recorded.
  perform pg_temp.dose(v_met, timestamptz '2026-09-14 13:00+08', 'confirmed', true);
  perform pg_temp.dose(v_met, timestamptz '2026-09-20 20:00+08', 'pending', false, timestamptz '2026-09-20 20:06+08');
  -- Amlodipine: 6 on time + 1 skipped above; one missed.
  perform pg_temp.dose(v_aml, timestamptz '2026-09-17 15:00+08', 'missed');
end $$;

-- ---------------------------------------------------------------------------
-- R2. Exclusions
-- ---------------------------------------------------------------------------
do $$
declare
  v_rex  uuid := 'bbbbbbbb-0000-4000-8000-000000000001';
  v_prn  uuid;
  v_stop uuid;
  v_live uuid;
  v_dose uuid;
begin
  raise notice '--- R2 exclusions ---';
  perform pg_temp.act_as(v_rex);
  v_prn := (save_medicine('{"name":"R2 Prn","dosage":"500 mg","form":"tablet","meal_requirement":"none",
    "priority":"medium","regimen":{"type":"asNeeded"}}') ->> 'medication_id')::uuid;
  v_live := (save_medicine('{"name":"R2 Live","dosage":"1 mg","form":"tablet","meal_requirement":"none",
    "priority":"medium","regimen":{"type":"daily","slots":[{"timing":{"kind":"fixed","time":"23:59"}}]}}')
    ->> 'medication_id')::uuid;
  perform stop_medicine(v_live);
  -- Updated in iteration 9 (D1, D8): an as-needed intake is not a dose event, so it is never
  -- counted. A dose_events row is always a scheduled dose: it still counts when its medicine
  -- is now flagged as-needed (a switch that starts tomorrow keeps today's doses in Record).
  perform record_as_needed_dose(v_prn, gen_random_uuid());
  reset role;
  if exists (select 1 from record_doses(v_rex, (now() at time zone 'Asia/Manila')::date - 1,
                                        (now() at time zone 'Asia/Manila')::date + 1) r
              where r.medication_id = v_prn)
     or exists (select 1 from v_adherence_summary where medication_id = v_prn) then
    raise exception 'FAIL R2: an as-needed intake was counted';
  end if;
  raise notice 'PASS R2 as-needed intakes are never counted';
  v_dose := pg_temp.dose(v_prn, timestamptz '2026-09-15 10:00+08', 'confirmed');
  if not exists (select 1 from record_doses(v_rex, '2026-09-14', '2026-09-20') r
                  where r.id = v_dose and r.outcome = 'on_time') then
    raise exception 'FAIL R2: a scheduled dose left Record when its medicine became as-needed';
  end if;
  delete from dose_events where id = v_dose;
  delete from as_needed_intakes where medication_id = v_prn;
  raise notice 'PASS R2 a scheduled dose of a medicine now flagged as-needed still counts';

  v_stop := pg_temp.mk_med(v_rex, 'R2 Stopped');
  v_dose := pg_temp.dose(v_stop, timestamptz '2026-06-10 08:00+08', 'missed');
  update medications set stopped_at = now(), is_active = false where id = v_stop;
  if not exists (select 1 from record_doses(v_rex, '2026-06-10', '2026-06-10') r
                  where r.id = v_dose and r.outcome = 'not_confirmed') then
    raise exception 'FAIL R2: a stopped medicine''s earlier missed dose was not counted';
  end if;
  raise notice 'PASS R2 a stopped medicine''s earlier missed dose still counts';

  if exists (select 1 from dose_events where medication_id = v_live and scheduled_for > now()) then
    raise exception 'FAIL R2: doses after a stop still exist';
  end if;
  raise notice 'PASS R2 doses removed at stop do not exist, so they are never counted';
end $$;

-- ---------------------------------------------------------------------------
-- R3. Timezone: the same answers in a UTC session and in a UTC+14 session
-- ---------------------------------------------------------------------------
do $$
declare
  v_rex uuid := 'bbbbbbbb-0000-4000-8000-000000000001';
  v_med uuid := pg_temp.mk_med(v_rex, 'R3 Tz');
  v_mon uuid; v_sun uuid; v_eve uuid; v_early uuid;
  v_tz  text;
  v_sum jsonb;
  v_first jsonb;
  r record;
begin
  raise notice '--- R3 timezone ---';
  v_mon := pg_temp.dose(v_med, timestamptz '2026-03-02 00:30+08');   -- Monday 00:30
  v_sun := pg_temp.dose(v_med, timestamptz '2026-03-01 23:30+08');   -- the Sunday before
  v_eve := pg_temp.dose(v_med, timestamptz '2026-03-03 22:30+08');
  v_early := pg_temp.dose(v_med, timestamptz '2026-03-04 05:00+08');
  foreach v_tz in array array['UTC', 'Pacific/Kiritimati'] loop
    perform set_config('timezone', v_tz, true);
    select * into r from record_doses(v_rex, '2026-03-02', '2026-03-08') x where x.id = v_mon;
    perform pg_temp.expect(format('R3 %s Monday 00:30 day', v_tz), r.local_day::text, '2026-03-02');
    perform pg_temp.expect(format('R3 %s Monday 00:30 period', v_tz), r.period, 'morning');
    perform pg_temp.expect(format('R3 %s Sunday 23:30 is in the previous week', v_tz),
      (select count(*)::text from record_doses(v_rex, '2026-03-02', '2026-03-08') x where x.id = v_sun), '0');
    perform pg_temp.expect(format('R3 %s Sunday 23:30 period', v_tz),
      (select x.period from record_doses(v_rex, '2026-02-23', '2026-03-01') x where x.id = v_sun), 'evening');
    perform pg_temp.expect(format('R3 %s 22:30 is evening', v_tz),
      (select x.period from record_doses(v_rex, '2026-03-02', '2026-03-08') x where x.id = v_eve), 'evening');
    perform pg_temp.expect(format('R3 %s 05:00 is morning', v_tz),
      (select x.period from record_doses(v_rex, '2026-03-02', '2026-03-08') x where x.id = v_early), 'morning');
    perform pg_temp.expect(format('R3 %s week bucket in the view', v_tz),
      (select period_start::text from v_adherence_summary
        where medication_id = v_med and period_type = 'week' and period_start = '2026-03-02'
          and unconfirmed_count = 3), '2026-03-02');

    perform pg_temp.act_as(v_rex);
    v_sum := record_summary('2026-03-02', '2026-03-08') - 'generated_local';
    perform pg_temp.expect(format('R3 %s local_today is the Manila date', v_tz),
      record_context() ->> 'local_today', to_char((now() at time zone 'Asia/Manila')::date, 'YYYY-MM-DD'));
    reset role;
    if v_first is null then
      v_first := v_sum;
    elsif v_first <> v_sum then
      raise exception 'FAIL R3: record_summary differs between sessions: % vs %', v_first, v_sum;
    end if;
  end loop;
  raise notice 'PASS R3 record_summary is identical in UTC and Pacific/Kiritimati sessions';
end $$;

-- ---------------------------------------------------------------------------
-- R4. Counts (157): totals, per medicine, and the view
-- ---------------------------------------------------------------------------
do $$
declare
  v_rex uuid := 'bbbbbbbb-0000-4000-8000-000000000001';
  s     jsonb;
  m     jsonb;
  v     record;
begin
  raise notice '--- R4 counts ---';
  perform pg_temp.act_as(v_rex);
  s := record_summary('2026-09-14', '2026-09-20');
  reset role;
  perform pg_temp.expect('R4 totals', (s -> 'totals')::text,
    '{"late": 1, "on_time": 19, "skipped": 1, "not_confirmed": 2}');
  select x into m from jsonb_array_elements(s -> 'by_medicine') x where x ->> 'name' = 'Metformin';
  perform pg_temp.expect('R4 Metformin', format('%s/%s/%s/%s', m ->> 'on_time', m ->> 'late', m ->> 'skipped', m ->> 'not_confirmed'), '13/1/0/1');
  select x into m from jsonb_array_elements(s -> 'by_medicine') x where x ->> 'name' = 'Amlodipine';
  perform pg_temp.expect('R4 Amlodipine', format('%s/%s/%s/%s', m ->> 'on_time', m ->> 'late', m ->> 'skipped', m ->> 'not_confirmed'), '6/0/1/1');
  perform pg_temp.expect('R4 cells cover 7 days', (select count(distinct x ->> 'day')::text from jsonb_array_elements(s -> 'cells') x), '7');

  select a.on_time_count, a.late_count, a.unconfirmed_count, a.confirmed_count, a.accountable_count
    into v
    from v_adherence_summary a join medications md on md.id = a.medication_id
   where md.owner_id = v_rex and md.name = 'Metformin' and a.period_type = 'week' and a.period_start = '2026-09-14';
  perform pg_temp.expect('R4 view Metformin on time/late/unconfirmed/confirmed/accountable',
    format('%s/%s/%s/%s/%s', v.on_time_count, v.late_count, v.unconfirmed_count, v.confirmed_count, v.accountable_count),
    '13/1/1/14/15');
end $$;
