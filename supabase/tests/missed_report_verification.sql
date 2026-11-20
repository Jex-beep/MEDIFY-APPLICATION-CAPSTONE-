-- Medify — weekly missed-dose report verification (iteration 14: W1-W5)
--
-- Who is due and when (08:00 Monday in the person's own time zone), what compile_missed_report
-- refuses and counts, and that the report reaches its owner only. Its own users:
--   ac000000-...-0001 Ada  Asia/Manila          primary user, history three weeks ago
--   ac000000-...-0002 Bea  America/Los_Angeles  a time zone behind UTC
--   ac000000-...-0003 Cal  Asia/Manila          a dose still undecided at compile time
--   ac000000-...-0004 Dee  deactivated          ac000000-...-0005 Eve  administrator
--   ac000000-...-0006 Fay  no doses             ac000000-...-0007 Gus  history last week
-- Fixed instants are weeks in the past, so the run time never matters; the one check against
-- the real "last week" (Gus) sets the compile hour to 0 so a Monday morning run cannot differ.
-- Runs in one transaction that is rolled back: nothing is left behind, even on a failure.
-- Every check raises on failure. Local development only.

begin;
set local timezone to 'UTC';

delete from auth.users where id::text like 'ac000000-0000-4000-8000-00000000000%';

create function pg_temp.mk_user(p_id uuid, p_phone text, p_name text, p_tz text)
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
    jsonb_build_object('display_name', p_name, 'timezone', p_tz), false,
    '', '', '', '', '', '', '', '');
  update profiles set timezone = p_tz where id = p_id;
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

create function pg_temp.u(n int) returns uuid language sql as $$
  select ('ac000000-0000-4000-8000-00000000000' || n)::uuid
$$;

-- The Monday three weeks before this week (Manila). Ada's report week is the week before it.
create function pg_temp.m() returns date language sql as $$
  select date_trunc('week', now() at time zone 'Asia/Manila')::date - 21
$$;

-- An owner-local wall-clock instant.
create function pg_temp.at(p_day date, p_time text, p_tz text default 'Asia/Manila')
returns timestamptz language sql as $$
  select (p_day + p_time::time) at time zone p_tz
$$;

create function pg_temp.med(p_owner uuid, p_name text)
returns uuid language plpgsql as $$
declare v uuid;
begin
  perform pg_temp.act_as(p_owner);
  v := (save_medicine(jsonb_build_object('name', p_name, 'dosage', '500 mg', 'form', 'tablet',
    'meal_requirement', 'none', 'priority', 'medium',
    'regimen', '{"type":"daily","slots":[{"timing":{"kind":"fixed","time":"03:00"}}]}'::jsonb))
    ->> 'medication_id')::uuid;
  reset role;
  delete from dose_events where medication_id = v;
  return v;
end $$;

-- A dose with its outcome: 'missed', 'on_time', 'late', 'skipped' or 'pending'.
create function pg_temp.dose(p_med uuid, p_at timestamptz, p_outcome text)
returns uuid language plpgsql as $$
declare v uuid;
begin
  insert into dose_events (medication_id, owner_id, scheduled_for, schedule_kind)
  select p_med, m.owner_id, p_at, 'clock' from medications m where m.id = p_med returning id into v;
  if p_outcome = 'missed' then
    update dose_events set status = 'missed' where id = v;
  elsif p_outcome = 'on_time' then
    update dose_events set status = 'confirmed', source = 'web', confirmed_at = p_at + interval '5 minutes' where id = v;
  elsif p_outcome = 'late' then
    update dose_events set status = 'missed' where id = v;
    update dose_events d set status = 'confirmed', source = 'web', confirmed_late = true,
           confirmed_at = grace_deadline(d) + interval '10 minutes' where d.id = v;
  elsif p_outcome = 'skipped' then
    update dose_events set status = 'skipped', source = 'web', skipped_at = p_at + interval '1 minute' where id = v;
  end if;
  return v;
end $$;

create function pg_temp.compile(p_owner uuid, p_now timestamptz) returns text language sql as $$
  select coalesce(r->>'reason', 'compiled ' || (r->>'week_start') || ' ' || (r->>'missed_count'))
    from compile_missed_report(p_owner, p_now) r;
$$;

create function pg_temp.due(p_owner uuid, p_now timestamptz) returns text language sql as $$
  select (p_owner in (select find_due_missed_reports(p_now, 100)))::text;
$$;

-- ---------------------------------------------------------------------------
-- Accounts
-- ---------------------------------------------------------------------------
do $$
begin
  perform pg_temp.mk_user(pg_temp.u(1), '639170009801', 'Ada Week14', 'Asia/Manila');
  perform pg_temp.mk_user(pg_temp.u(2), '639170009802', 'Bea Week14', 'America/Los_Angeles');
  perform pg_temp.mk_user(pg_temp.u(3), '639170009803', 'Cal Week14', 'Asia/Manila');
  perform pg_temp.mk_user(pg_temp.u(4), '639170009804', 'Dee Week14', 'Asia/Manila');
  perform pg_temp.mk_user(pg_temp.u(5), '639170009805', 'Eve Week14', 'Asia/Manila');
  perform pg_temp.mk_user(pg_temp.u(6), '639170009806', 'Fay Week14', 'Asia/Manila');
  perform pg_temp.mk_user(pg_temp.u(7), '639170009807', 'Gus Week14', 'Asia/Manila');
end $$;

-- ---------------------------------------------------------------------------
-- W1. Privileges
-- ---------------------------------------------------------------------------
do $$
declare
  f text;
begin
  perform pg_temp.act_as(pg_temp.u(1));
  perform pg_temp.expect_error('select * from weekly_missed_reports', '42501', 'W1 client cannot read the table');
  perform pg_temp.expect_error(
    'insert into weekly_missed_reports (owner_id, week_start, missed_count) values (auth.uid(), ''2026-11-02'', 0)',
    '42501', 'W1 client cannot write the table');
  perform pg_temp.expect_error('select find_due_missed_reports(now(), 10)', '42501', 'W1 client cannot list due reports');
  perform pg_temp.expect_error('select compile_missed_report(auth.uid(), now())', '42501', 'W1 client cannot compile');
  perform pg_temp.expect_error('select missed_report_week(auth.uid(), now())', '42501', 'W1 client cannot call the week helper');
  reset role;
  perform set_config('role', 'anon', true);
  perform pg_temp.expect_error('select my_missed_report()', '42501', 'W1 anon cannot read a report');
  perform pg_temp.expect_error('select mark_missed_report_read(''2026-11-02'')', '42501', 'W1 anon cannot mark one read');
  reset role;
  perform pg_temp.expect('W1 service role cannot call the week helper',
    has_function_privilege('service_role', 'missed_report_week(uuid, timestamptz)', 'execute')::text, 'false');
  perform pg_temp.expect('W1 service role can compile',
    has_function_privilege('service_role', 'compile_missed_report(uuid, timestamptz)', 'execute')::text, 'true');
  perform pg_temp.expect('W1 service role can list due reports',
    has_function_privilege('service_role', 'find_due_missed_reports(timestamptz, int)', 'execute')::text, 'true');
  foreach f in array array['missed_report_week', 'find_due_missed_reports', 'compile_missed_report',
                           'my_missed_report', 'mark_missed_report_read'] loop
    perform pg_temp.expect('W1 ' || f || ' is definer with a fixed search_path',
      (select (p.prosecdef and p.proconfig @> array['search_path=public, pg_temp'])::text
         from pg_proc p where p.proname = f and p.pronamespace = 'public'::regnamespace), 'true');
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- W2. The week and the 08:00 rule
-- ---------------------------------------------------------------------------
do $$
declare
  m date := pg_temp.m();
begin
  perform pg_temp.expect('W2 Monday 07:59 Manila: not due',
    missed_report_week(pg_temp.u(1), pg_temp.at(m, '07:59'))::text, null);
  perform pg_temp.expect('W2 Monday 08:00 Manila: the week just ended',
    missed_report_week(pg_temp.u(1), pg_temp.at(m, '08:00'))::text, (m - 7)::text);
  perform pg_temp.expect('W2 Sunday 23:59 Manila: the week before',
    missed_report_week(pg_temp.u(1), pg_temp.at(m - 1, '23:59'))::text, (m - 14)::text);
  -- 09:00 Monday in Manila is still Sunday afternoon in Los Angeles.
  perform pg_temp.expect('W2 Los Angeles on its Sunday: the week before',
    missed_report_week(pg_temp.u(2), pg_temp.at(m, '09:00'))::text, (m - 14)::text);
  perform pg_temp.expect('W2 Los Angeles 08:00 Monday local: the week just ended',
    missed_report_week(pg_temp.u(2), pg_temp.at(m, '08:00', 'America/Los_Angeles'))::text, (m - 7)::text);
  perform pg_temp.expect('W2 an unknown account has no week',
    missed_report_week(gen_random_uuid(), pg_temp.at(m, '09:00'))::text, null);
  update system_timing set missed_report_hour = 10;
  perform pg_temp.expect('W2 the hour comes from system_timing',
    missed_report_week(pg_temp.u(1), pg_temp.at(m, '09:59'))::text, null);
  update system_timing set missed_report_hour = 8;
end $$;

-- ---------------------------------------------------------------------------
-- W3. Compiling: refusals and the count
-- ---------------------------------------------------------------------------
do $$
declare
  m date := pg_temp.m();
  w date := pg_temp.m() - 7;
  v_med uuid;
begin
  -- Ada, week w: two left unconfirmed (Monday, Sunday 23:30); on time, late and skipped are not counted;
  -- a Monday 00:30 dose belongs to the next week.
  v_med := pg_temp.med(pg_temp.u(1), 'Weekly Alpha');
  perform pg_temp.dose(v_med, pg_temp.at(w, '10:00'), 'missed');
  perform pg_temp.dose(v_med, pg_temp.at(w + 1, '10:00'), 'on_time');
  perform pg_temp.dose(v_med, pg_temp.at(w + 2, '10:00'), 'late');
  perform pg_temp.dose(v_med, pg_temp.at(w + 3, '10:00'), 'skipped');
  perform pg_temp.dose(v_med, pg_temp.at(w + 6, '23:30'), 'missed');
  perform pg_temp.dose(v_med, pg_temp.at(m, '00:30'), 'missed');

  perform pg_temp.expect('W3 before 08:00: not_due', pg_temp.compile(pg_temp.u(1), pg_temp.at(m, '07:59')), 'not_due');
  perform pg_temp.expect('W3 at 08:00: compiled with two missed',
    pg_temp.compile(pg_temp.u(1), pg_temp.at(m, '08:00')), 'compiled ' || w::text || ' 2');
  perform pg_temp.expect('W3 the row', (select missed_count || ' ' || (read_at is null)
    from weekly_missed_reports where owner_id = pg_temp.u(1) and week_start = w), '2 true');
  perform pg_temp.expect('W3 twice: already_compiled',
    pg_temp.compile(pg_temp.u(1), pg_temp.at(m, '09:00')), 'already_compiled');

  -- Cal: a Sunday 23:50 dose with a 30-minute grace is still undecided at 00:10 Monday.
  update system_timing set missed_report_hour = 0;
  v_med := pg_temp.med(pg_temp.u(3), 'Weekly Gamma');
  perform pg_temp.dose(v_med, pg_temp.at(w + 6, '23:50'), 'pending');
  perform pg_temp.expect('W3 a dose still open: still_open',
    pg_temp.compile(pg_temp.u(3), pg_temp.at(m, '00:10')), 'still_open');
  perform pg_temp.expect('W3 nothing written while open',
    (select count(*) from weekly_missed_reports where owner_id = pg_temp.u(3))::text, '0');
  perform pg_temp.expect('W3 after its grace: compiled, the dose counts',
    pg_temp.compile(pg_temp.u(3), pg_temp.at(m, '00:30')), 'compiled ' || w::text || ' 1');
  update system_timing set missed_report_hour = 8;

  -- Dee deactivated, Eve an administrator, Fay without doses, an unknown id.
  v_med := pg_temp.med(pg_temp.u(4), 'Weekly Delta');
  perform pg_temp.dose(v_med, pg_temp.at(w, '10:00'), 'missed');
  update account_status set state = 'deactivated' where account_id = pg_temp.u(4);
  v_med := pg_temp.med(pg_temp.u(5), 'Weekly Echo');
  perform pg_temp.dose(v_med, pg_temp.at(w, '10:00'), 'missed');
  insert into admins (account_id, note) values (pg_temp.u(5), 'it-14 verification');
  perform pg_temp.expect('W3 deactivated: inactive', pg_temp.compile(pg_temp.u(4), pg_temp.at(m, '08:00')), 'inactive');
  perform pg_temp.expect('W3 administrator: admin', pg_temp.compile(pg_temp.u(5), pg_temp.at(m, '08:00')), 'admin');
  perform pg_temp.expect('W3 no doses: no_doses', pg_temp.compile(pg_temp.u(6), pg_temp.at(m, '08:00')), 'no_doses');
  perform pg_temp.expect('W3 unknown: gone', pg_temp.compile(gen_random_uuid(), pg_temp.at(m, '08:00')), 'gone');
  perform pg_temp.expect('W3 refusals write nothing',
    (select count(*) from weekly_missed_reports where owner_id in (pg_temp.u(4), pg_temp.u(5), pg_temp.u(6)))::text, '0');
end $$;

-- ---------------------------------------------------------------------------
-- W4. Who is listed as due
-- ---------------------------------------------------------------------------
do $$
declare
  m date := pg_temp.m();
  w date := pg_temp.m() - 7;
  v_med uuid;
begin
  -- Bea (Los Angeles) has a missed dose in her week w.
  v_med := pg_temp.med(pg_temp.u(2), 'Weekly Beta');
  perform pg_temp.dose(v_med, pg_temp.at(w + 2, '10:00', 'America/Los_Angeles'), 'missed');
  perform pg_temp.expect('W4 Bea not due on her Sunday', pg_temp.due(pg_temp.u(2), pg_temp.at(m, '09:00')), 'false');
  perform pg_temp.expect('W4 Bea due at 08:00 her Monday',
    pg_temp.due(pg_temp.u(2), pg_temp.at(m, '08:00', 'America/Los_Angeles')), 'true');
  perform pg_temp.expect('W4 Ada, already compiled, not listed', pg_temp.due(pg_temp.u(1), pg_temp.at(m, '09:00')), 'false');
  perform pg_temp.expect('W4 deactivated not listed', pg_temp.due(pg_temp.u(4), pg_temp.at(m, '09:00')), 'false');
  perform pg_temp.expect('W4 administrator not listed', pg_temp.due(pg_temp.u(5), pg_temp.at(m, '09:00')), 'false');
  perform pg_temp.expect('W4 no doses not listed', pg_temp.due(pg_temp.u(6), pg_temp.at(m, '09:00')), 'false');
  perform pg_temp.expect('W4 compiled from the list',
    pg_temp.compile(pg_temp.u(2), pg_temp.at(m, '08:00', 'America/Los_Angeles')), 'compiled ' || w::text || ' 1');
  perform pg_temp.expect('W4 then no longer listed',
    pg_temp.due(pg_temp.u(2), pg_temp.at(m, '09:00', 'America/Los_Angeles')), 'false');
  perform pg_temp.expect_error('select find_due_missed_reports(now(), 0)', 'MDV01', 'W4 limit 0 refused');
  perform pg_temp.expect_error('select find_due_missed_reports(now(), 101)', 'MDV01', 'W4 limit 101 refused');
end $$;

-- ---------------------------------------------------------------------------
-- W5. Reading: own report only, the live count, marking read, deletion
-- ---------------------------------------------------------------------------
do $$
declare
  g date := date_trunc('week', now() at time zone 'Asia/Manila')::date - 7;  -- Gus's last week
  v_med uuid;
  v_a uuid;
  v_b uuid;
  r jsonb;
begin
  v_med := pg_temp.med(pg_temp.u(7), 'Weekly Golf');
  v_a := pg_temp.dose(v_med, pg_temp.at(g + 1, '10:00'), 'missed');
  v_b := pg_temp.dose(v_med, pg_temp.at(g + 2, '10:00'), 'missed');

  -- A future time is clamped to now: compiled for the real last week, never for a later one.
  update system_timing set missed_report_hour = 0;
  perform pg_temp.expect('W5 future p_now clamped', pg_temp.compile(pg_temp.u(7), now() + interval '8 days'),
    'compiled ' || g::text || ' 2');
  update system_timing set missed_report_hour = 8;
  insert into weekly_missed_reports (owner_id, week_start, missed_count) values (pg_temp.u(7), g - 7, 5);

  perform pg_temp.act_as(pg_temp.u(7));
  r := my_missed_report();
  reset role;
  perform pg_temp.expect('W5 own report, last week only, live count', r::text,
    jsonb_build_object('week_start', g::text, 'week_end', (g + 6)::text, 'compiled_count', 2,
                       'missed_count', 2, 'read_at', null)::text);

  -- Another person never sees it, and cannot mark it read.
  perform pg_temp.act_as(pg_temp.u(1));
  perform pg_temp.expect('W5 someone else sees nothing of it', my_missed_report()::text, null);
  perform pg_temp.expect('W5 someone else cannot mark it', mark_missed_report_read(g)::text, '{"marked": false}');
  reset role;
  perform pg_temp.expect('W5 still unread', (select (read_at is null)::text from weekly_missed_reports
    where owner_id = pg_temp.u(7) and week_start = g), 'true');

  -- A confirmation arriving later (offline sync) lowers the live count; at zero there is no report.
  update dose_events set status = 'confirmed', source = 'web', confirmed_at = scheduled_for + interval '2 minutes' where id = v_a;
  perform pg_temp.act_as(pg_temp.u(7));
  perform pg_temp.expect('W5 live count follows the record', (my_missed_report()->>'missed_count'), '1');
  reset role;
  update dose_events set status = 'confirmed', source = 'web', confirmed_at = scheduled_for + interval '2 minutes' where id = v_b;
  perform pg_temp.act_as(pg_temp.u(7));
  perform pg_temp.expect('W5 nothing left unconfirmed: no report', my_missed_report()::text, null);
  reset role;
  update dose_events set status = 'missed', confirmed_at = null, source = null where id = v_b;

  perform pg_temp.act_as(pg_temp.u(7));
  perform pg_temp.expect('W5 owner marks it read', mark_missed_report_read(g)::text, '{"marked": true}');
  perform pg_temp.expect('W5 a second time: nothing to mark', mark_missed_report_read(g)::text, '{"marked": false}');
  perform pg_temp.expect('W5 read_at returned', (my_missed_report()->>'read_at' is not null)::text, 'true');
  reset role;

  -- Deactivated: no report is shown.
  update account_status set state = 'deactivated' where account_id = pg_temp.u(7);
  perform pg_temp.act_as(pg_temp.u(7));
  perform pg_temp.expect('W5 inactive: nothing', my_missed_report()::text, null);
  reset role;

  -- Deleting the account removes its reports.
  delete from auth.users where id = pg_temp.u(7);
  perform pg_temp.expect('W5 deleted with the account',
    (select count(*) from weekly_missed_reports where owner_id = pg_temp.u(7))::text, '0');
end $$;

do $$ begin raise notice 'missed report verification passed'; end $$;

rollback;
