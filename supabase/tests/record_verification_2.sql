-- Medify — record verification, part 2 (iteration 6: R5-R8)
--
-- Validation, history (search, filters, paging, sorts), access for companions and strangers
-- (FR-25, NFR-17), grants, and the p_now clamp. Runs after record_verification_1.sql and uses
-- its users and its 14-20 Sep 2026 fixture week (23 decided doses for Rex).

set timezone to 'UTC';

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

create function pg_temp.expect(p_label text, p_got text, p_want text)
returns void language plpgsql as $$
begin
  if p_got is distinct from p_want then
    raise exception 'FAIL %: got % expected %', p_label, p_got, p_want;
  end if;
  raise notice 'PASS %', p_label;
end $$;

-- History for the fixture week as the current caller.
create function pg_temp.hist(p_search text, p_sort text, p_limit int, p_offset int,
                             p_med uuid default null, p_outcome text default null,
                             p_pairing uuid default null)
returns jsonb language sql as $$
  select record_history('2026-09-14', '2026-09-20', p_med, p_outcome, p_search, p_sort,
                        p_limit, p_offset, p_pairing);
$$;

-- ---------------------------------------------------------------------------
-- R5. Validation: every bad argument raises MDV01
-- ---------------------------------------------------------------------------
do $$
begin
  raise notice '--- R5 validation ---';
  perform pg_temp.act_as('bbbbbbbb-0000-4000-8000-000000000001');
  perform pg_temp.expect_error('select record_summary(''2026-09-20'', ''2026-09-14'')', 'MDV01', 'R5 from after to');
  perform pg_temp.expect_error('select record_summary(''2026-01-01'', ''2027-01-02'')', 'MDV01', 'R5 a span of 367 days');
  perform record_summary('2026-01-01', '2027-01-01');
  raise notice 'PASS R5 a span of 366 days is allowed';
  perform pg_temp.expect_error('select record_summary(null, ''2026-09-14'')', 'MDV01', 'R5 null from');
  perform pg_temp.expect_error('select record_summary(''2026-09-14'', null)', 'MDV01', 'R5 null to');
  perform pg_temp.expect_error('select pg_temp.hist(null, ''date_desc'', 0, 0)', 'MDV01', 'R5 limit 0');
  perform pg_temp.expect_error('select pg_temp.hist(null, ''date_desc'', 101, 0)', 'MDV01', 'R5 limit 101');
  perform pg_temp.expect_error('select pg_temp.hist(null, ''date_desc'', 10, -1)', 'MDV01', 'R5 offset -1');
  perform pg_temp.expect_error('select pg_temp.hist(null, ''date_desc'', 10, 5001)', 'MDV01', 'R5 offset 5001');
  perform pg_temp.expect_error('select pg_temp.hist(null, ''x'', 10, 0)', 'MDV01', 'R5 sort x');
  perform pg_temp.expect_error('select pg_temp.hist(null, ''date_desc'', 10, 0, null, ''missed'')', 'MDV01', 'R5 outcome missed');
  perform pg_temp.expect_error(format('select pg_temp.hist(%L, ''date_desc'', 10, 0)', repeat('a', 61)), 'MDV01', 'R5 search of 61 characters');
  perform pg_temp.hist(repeat('a', 60), 'date_desc', 10, 0);
  raise notice 'PASS R5 search of 60 characters is allowed';
  perform pg_temp.expect_error('select record_trend(''2026-06-01'', ''2026-09-01'', ''week'')', 'MDV01', 'R5 trend week over 92 days');
  perform pg_temp.expect_error('select record_trend(''2026-06-01'', ''2026-06-30'', ''day'')', 'MDV01', 'R5 trend bucket day');
  perform record_trend('2026-06-01', '2026-08-31', 'week');
  raise notice 'PASS R5 trend week over 91 days is allowed';
end $$;

-- ---------------------------------------------------------------------------
-- R6. History
-- ---------------------------------------------------------------------------
do $$
declare
  v_aml uuid;
  h     jsonb;
  p1    jsonb;
  p2    jsonb;
  v_ids text[];
  v_n   int;
begin
  raise notice '--- R6 history ---';
  select id into v_aml from medications
   where owner_id = 'bbbbbbbb-0000-4000-8000-000000000001' and name = 'Amlodipine';
  perform pg_temp.act_as('bbbbbbbb-0000-4000-8000-000000000001');

  perform pg_temp.expect('R6 total', pg_temp.hist(null, 'date_desc', 100, 0) ->> 'total', '23');
  perform pg_temp.expect('R6 search % is literal', pg_temp.hist('%', 'date_desc', 10, 0) ->> 'total', '0');
  perform pg_temp.expect('R6 search _ is literal', pg_temp.hist('_', 'date_desc', 10, 0) ->> 'total', '0');
  h := pg_temp.hist(' met ', 'date_desc', 100, 0);
  perform pg_temp.expect('R6 search met', h ->> 'total', '15');
  perform pg_temp.expect('R6 search met: Metformin only',
    (select string_agg(distinct x ->> 'medication_name', ',') from jsonb_array_elements(h -> 'rows') x), 'Metformin');
  perform pg_temp.expect('R6 medicine filter', pg_temp.hist(null, 'date_desc', 100, 0, v_aml) ->> 'total', '8');
  perform pg_temp.expect('R6 outcome filter', pg_temp.hist(null, 'date_desc', 100, 0, null, 'not_confirmed') ->> 'total', '2');
  perform pg_temp.expect('R6 both filters', pg_temp.hist(null, 'date_desc', 100, 0, v_aml, 'skipped') ->> 'total', '1');

  -- Paging: two pages of 10, stable and disjoint, each with the full total.
  p1 := pg_temp.hist(null, 'medicine', 10, 0);
  p2 := pg_temp.hist(null, 'medicine', 10, 10);
  select array_agg(x ->> 'id') into v_ids from (
    select jsonb_array_elements(p1 -> 'rows') x union all select jsonb_array_elements(p2 -> 'rows')) q;
  select count(distinct u) into v_n from unnest(v_ids) u;
  perform pg_temp.expect('R6 pages are disjoint', format('%s/%s', array_length(v_ids, 1), v_n), '20/20');
  perform pg_temp.expect('R6 page total', p2 ->> 'total', '23');
  perform pg_temp.expect('R6 paging is stable', (pg_temp.hist(null, 'medicine', 10, 10) -> 'rows')::text, (p2 -> 'rows')::text);
  perform pg_temp.expect('R6 last page', jsonb_array_length(pg_temp.hist(null, 'medicine', 10, 20) -> 'rows')::text, '3');

  -- Sorts, each on 3 rows.
  h := pg_temp.hist(null, 'date_desc', 3, 0);
  perform pg_temp.expect('R6 date_desc', ((h -> 'rows' -> 0 ->> 'scheduled_for')::timestamptz > (h -> 'rows' -> 1 ->> 'scheduled_for')::timestamptz
    and (h -> 'rows' -> 1 ->> 'scheduled_for')::timestamptz > (h -> 'rows' -> 2 ->> 'scheduled_for')::timestamptz)::text, 'true');
  perform pg_temp.expect('R6 date_desc first', h -> 'rows' -> 0 ->> 'local_time', '20:00');
  h := pg_temp.hist(null, 'date_asc', 3, 0);
  perform pg_temp.expect('R6 date_asc', format('%s %s %s', h -> 'rows' -> 0 ->> 'local_time',
    h -> 'rows' -> 1 ->> 'local_time', h -> 'rows' -> 2 ->> 'local_time'), '08:00 09:00 13:00');
  h := pg_temp.hist(null, 'medicine', 3, 0);
  perform pg_temp.expect('R6 medicine', format('%s %s %s', h -> 'rows' -> 0 ->> 'medication_name',
    h -> 'rows' -> 1 ->> 'medication_name', h -> 'rows' -> 2 ->> 'medication_name'), 'Amlodipine Amlodipine Amlodipine');
  perform pg_temp.expect('R6 medicine then newest first', h -> 'rows' -> 0 ->> 'local_day', '2026-09-20');
  h := pg_temp.hist(null, 'status', 3, 0);
  perform pg_temp.expect('R6 status', format('%s %s %s', h -> 'rows' -> 0 ->> 'outcome',
    h -> 'rows' -> 1 ->> 'outcome', h -> 'rows' -> 2 ->> 'outcome'), 'not_confirmed not_confirmed late');

  h := pg_temp.hist(null, 'date_desc', 1, 0, null, 'not_confirmed');
  perform pg_temp.expect('R6 the withdrawn dose shows when it was withdrawn',
    format('%s %s', h -> 'rows' -> 0 ->> 'local_time', h -> 'rows' -> 0 ->> 'withdrawn_local_time'), '20:00 20:06');
  h := pg_temp.hist(null, 'date_asc', 1, 0);
  perform pg_temp.expect('R6 confirmed local time', h -> 'rows' -> 0 ->> 'confirmed_local_time', '08:03');
end $$;

-- ---------------------------------------------------------------------------
-- R7. Access (FR-25, NFR-17)
-- ---------------------------------------------------------------------------
do $$
declare
  v_rex  uuid := 'bbbbbbbb-0000-4000-8000-000000000001';
  v_joy  uuid := 'bbbbbbbb-0000-4000-8000-000000000002';
  v_sam  uuid := 'bbbbbbbb-0000-4000-8000-000000000003';
  v_pair uuid;
  v_own  jsonb;
  v_fn   text;
  q      text;
begin
  raise notice '--- R7 access ---';
  select id into v_pair from pairings where primary_user_id = v_rex and companion_id = v_joy;
  q := format('select record_summary(''2026-09-14'', ''2026-09-20'', %L)', v_pair);

  perform pg_temp.act_as(v_rex);
  v_own := record_summary('2026-09-14', '2026-09-20') - 'generated_local';

  perform pg_temp.act_as(v_joy);
  perform pg_temp.expect('R7 Joy reads Rex''s context', record_context(v_pair) ->> 'display_name', 'Rex');
  perform pg_temp.expect('R7 Joy reads Rex''s summary',
    (record_summary('2026-09-14', '2026-09-20', v_pair) - 'generated_local')::text, v_own::text);
  perform pg_temp.expect('R7 Joy reads Rex''s history', pg_temp.hist(null, 'date_desc', 5, 0, null, null, v_pair) ->> 'total', '23');
  perform pg_temp.expect('R7 Joy without a pairing reads her own (empty) record',
    format('%s %s', record_context() -> 'medicines', record_summary('2026-09-14', '2026-09-20') -> 'totals'),
    '[] {"late": 0, "on_time": 0, "skipped": 0, "not_confirmed": 0}');
  perform pg_temp.expect('R7 record_trend has no pairing: Joy gets her own data',
    record_trend('2026-09-14', '2026-09-20', 'week')::text, '[]');
  if (select count(*) from v_adherence_summary where owner_id = v_rex) <> 0 then
    raise exception 'FAIL R7: Joy read Rex''s rows in v_adherence_summary';
  end if;
  raise notice 'PASS R7 Joy reads 0 of Rex''s rows in v_adherence_summary';
  perform pg_temp.expect_error('select record_doses(''bbbbbbbb-0000-4000-8000-000000000001'', ''2026-09-14'', ''2026-09-20'')', '42501', 'R7 record_doses is not callable');
  perform pg_temp.expect_error(format('select record_owner(%L)', v_pair), '42501', 'R7 record_owner is not callable');
  perform pg_temp.expect_error('select record_check_range(''2026-09-14'', ''2026-09-20'')', '42501', 'R7 record_check_range is not callable');

  perform pg_temp.act_as(v_sam);
  perform pg_temp.expect_error(q, 'MDP01', 'R7 a stranger with Joy''s pairing id');
  perform pg_temp.expect_error(format('select record_context(%L)', v_pair), 'MDP01', 'R7 a stranger reads the context');

  perform pg_temp.act_as(v_rex);
  perform set_pairing_status(v_pair, 'paused');
  perform pg_temp.act_as(v_joy);
  perform pg_temp.expect_error(q, 'MDP01', 'R7 paused');
  perform pg_temp.expect_error(format('select pg_temp.hist(null, ''date_desc'', 5, 0, null, null, %L)', v_pair), 'MDP01', 'R7 paused history');
  perform pg_temp.act_as(v_rex);
  perform set_pairing_status(v_pair, 'active');
  perform pg_temp.act_as(v_joy);
  execute q;
  raise notice 'PASS R7 resumed: Joy reads again';

  reset role;
  update account_status set state = 'deactivated', changed_at = now() where account_id = v_rex;
  perform pg_temp.act_as(v_joy);
  perform pg_temp.expect_error(q, 'MDP01', 'R7 Rex deactivated');
  reset role;
  update account_status set state = 'active', changed_at = now() where account_id = v_rex;
  update pairings set status = 'revoked' where id = v_pair;
  perform pg_temp.act_as(v_joy);
  perform pg_temp.expect_error(q, 'MDP01', 'R7 revoked');
  reset role;

  foreach v_fn in array array['record_context(uuid)', 'record_summary(date, date, uuid)',
      'record_history(date, date, uuid, text, text, text, int, int, uuid)', 'record_trend(date, date, text)'] loop
    if has_function_privilege('anon', v_fn, 'execute') then
      raise exception 'FAIL R7: anon can execute %', v_fn;
    end if;
    if not has_function_privilege('authenticated', v_fn, 'execute') then
      raise exception 'FAIL R7: authenticated cannot execute %', v_fn;
    end if;
  end loop;
  foreach v_fn in array array['record_owner(uuid)', 'record_check_range(date, date)',
      'record_doses(uuid, date, date, timestamptz)'] loop
    if has_function_privilege('anon', v_fn, 'execute') or has_function_privilege('authenticated', v_fn, 'execute') then
      raise exception 'FAIL R7: % is callable by a client role', v_fn;
    end if;
  end loop;
  raise notice 'PASS R7 grants: 4 RPCs for authenticated only; helpers for nobody';
end $$;

-- ---------------------------------------------------------------------------
-- R8. p_now is clamped to now(): a future p_now cannot decide a dose early
-- ---------------------------------------------------------------------------
do $$
declare
  v_rex  uuid := 'bbbbbbbb-0000-4000-8000-000000000001';
  v_med  uuid;
  v_dose uuid;
  v_day  date := (now() at time zone 'Asia/Manila')::date;
begin
  raise notice '--- R8 clamp ---';
  insert into medications (owner_id, name, dosage, form, regimen_type, priority, meal_requirement,
                           starts_on, regimen_effective_from)
  values (v_rex, 'R8 Clamp', '1 mg', 'tablet', 'daily', 'high', 'none', current_date - 1, now() - interval '1 day')
  returning id into v_med;
  insert into dose_events (medication_id, owner_id, scheduled_for, schedule_kind)
  values (v_med, v_rex, now() + interval '2 hours', 'clock') returning id into v_dose;
  if exists (select 1 from record_doses(v_rex, v_day, v_day + 1, now() + interval '10 days') r where r.id = v_dose) then
    raise exception 'FAIL R8: a future p_now decided a dose that is not due yet';
  end if;
  raise notice 'PASS R8 a future p_now is clamped to now()';
end $$;
