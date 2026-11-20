-- Medify — iteration 14, migration 2: the weekly missed-dose report, functions (plan D2-D4)
--
-- FR-39i. The scheduler asks which accounts are due (find_due_missed_reports) and compiles
-- each (compile_missed_report). The app reads its own report (my_missed_report) and marks it
-- read (mark_missed_report_read). Every decision is made here, in the owner's time zone; the
-- server only passes the run time, which is clamped so nothing is ever compiled early.
--
-- The count uses record_doses and dose_outcome, so the report agrees with Record and Today.
--
-- SQLSTATE: MDV01 a limit outside 1 to 100.

-- ---------------------------------------------------------------------------
-- D2. The week that is due: the Monday of the owner-local week before the one containing
-- p_now, from missed_report_hour on Monday. Null before that hour (the week just ended is not
-- due yet, and the one before it is no longer the latest) and for an unknown account.
-- Internal: granted to nobody.
-- ---------------------------------------------------------------------------
create or replace function missed_report_week(p_owner uuid, p_now timestamptz)
returns date
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_tz     text;
  v_local  timestamp;
  v_monday date;
  v_hour   smallint;
begin
  select coalesce(p.timezone, 'Asia/Manila') into v_tz from profiles p where p.id = p_owner;
  if not found then
    return null;
  end if;
  select t.missed_report_hour into v_hour from system_timing t;
  v_local := p_now at time zone v_tz;
  v_monday := date_trunc('week', v_local)::date;
  if v_local < v_monday + make_interval(hours => coalesce(v_hour, 8)) then
    return null;
  end if;
  return v_monday - 7;
end;
$$;

-- The owner's scheduled doses whose scheduled moment lies in the owner-local week starting
-- p_week (Monday 00:00 to the next Monday 00:00). Internal: granted to nobody.
create or replace function missed_report_doses(p_owner uuid, p_week date)
returns setof dose_events
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select d.*
    from dose_events d
    cross join (select coalesce((select p.timezone from profiles p where p.id = p_owner),
                                'Asia/Manila') as name) tz
   where d.owner_id = p_owner
     and d.scheduled_for >= p_week::timestamp at time zone tz.name
     and d.scheduled_for < (p_week + 7)::timestamp at time zone tz.name;
$$;

-- ---------------------------------------------------------------------------
-- Accounts whose report is due and not yet compiled (service role).
-- ---------------------------------------------------------------------------
create or replace function find_due_missed_reports(
  p_now   timestamptz default now(),
  p_limit int         default 50
)
returns setof uuid
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_now timestamptz := least(coalesce(p_now, now()), now());
begin
  if p_limit is null or p_limit < 1 or p_limit > 100 then
    raise exception 'limit must be 1 to 100' using errcode = 'MDV01';
  end if;
  return query
    select x.account_id
      from (
        select s.account_id, missed_report_week(s.account_id, v_now) as wk
          from account_status s
         where s.state = 'active'
           and not exists (select 1 from admins a where a.account_id = s.account_id)
      ) x
     where x.wk is not null
       and not exists (select 1 from weekly_missed_reports r
                        where r.owner_id = x.account_id and r.week_start = x.wk)
       and exists (select 1 from missed_report_doses(x.account_id, x.wk))
     order by x.account_id
     limit p_limit;
end;
$$;

-- ---------------------------------------------------------------------------
-- D3. Compile one account's report (service role). Writes nothing on a refusal.
-- ---------------------------------------------------------------------------
create or replace function compile_missed_report(p_owner uuid, p_now timestamptz default now())
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_now    timestamptz := least(coalesce(p_now, now()), now());
  v_state  account_state;
  v_week   date;
  v_total  int;
  v_open   int;
  v_missed int;
  v_id     uuid;
begin
  -- A deactivation or deletion in progress finishes first; this report then sees its result.
  select s.state into v_state from account_status s where s.account_id = p_owner for share;
  if not found then
    return jsonb_build_object('compiled', false, 'reason', 'gone');
  end if;
  if v_state <> 'active' then
    return jsonb_build_object('compiled', false, 'reason', 'inactive');
  end if;
  if exists (select 1 from admins a where a.account_id = p_owner) then
    return jsonb_build_object('compiled', false, 'reason', 'admin');
  end if;

  v_week := missed_report_week(p_owner, v_now);
  if v_week is null then
    return jsonb_build_object('compiled', false, 'reason', 'not_due');
  end if;
  if exists (select 1 from weekly_missed_reports r where r.owner_id = p_owner and r.week_start = v_week) then
    return jsonb_build_object('compiled', false, 'reason', 'already_compiled');
  end if;

  select count(*), count(*) filter (where dose_outcome(d, v_now) = 'open')
    into v_total, v_open
    from missed_report_doses(p_owner, v_week) d;
  if v_total = 0 then
    return jsonb_build_object('compiled', false, 'reason', 'no_doses');
  end if;
  -- A dose still inside its grace (or an undone one still confirmable) could yet be taken:
  -- the next pass asks again rather than report it as missed.
  if v_open > 0 then
    return jsonb_build_object('compiled', false, 'reason', 'still_open');
  end if;

  select count(*) into v_missed
    from record_doses(p_owner, v_week, v_week + 6, v_now) r
   where r.outcome = 'not_confirmed';

  insert into weekly_missed_reports (owner_id, week_start, missed_count, compiled_at)
  values (p_owner, v_week, v_missed, v_now)
  on conflict (owner_id, week_start) do nothing
  returning id into v_id;
  if v_id is null then
    return jsonb_build_object('compiled', false, 'reason', 'already_compiled');
  end if;

  return jsonb_build_object(
    'compiled', true,
    'report_id', v_id,
    'week_start', to_char(v_week, 'YYYY-MM-DD'),
    'week_end', to_char(v_week + 6, 'YYYY-MM-DD'),
    'missed_count', v_missed);
end;
$$;

-- ---------------------------------------------------------------------------
-- D4. The signed-in person's own report for their last complete week, with the live count
-- (an offline confirmation that arrived later lowers it). Null when there is none, when the
-- live count is 0, or when the caller is not active. Never anyone else's (FR-39i).
-- ---------------------------------------------------------------------------
create or replace function my_missed_report()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_me   uuid := auth.uid();
  v_tz   text;
  v_week date;
  v_row  weekly_missed_reports;
  v_live int;
begin
  if v_me is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if not is_account_active(v_me) then
    return null;
  end if;
  select coalesce(p.timezone, 'Asia/Manila') into v_tz from profiles p where p.id = v_me;
  v_week := date_trunc('week', now() at time zone coalesce(v_tz, 'Asia/Manila'))::date - 7;

  select * into v_row from weekly_missed_reports r where r.owner_id = v_me and r.week_start = v_week;
  if not found then
    return null;
  end if;

  select count(*) into v_live
    from record_doses(v_me, v_week, v_week + 6, now()) r
   where r.outcome = 'not_confirmed';
  if v_live = 0 then
    return null;
  end if;

  return jsonb_build_object(
    'week_start', to_char(v_week, 'YYYY-MM-DD'),
    'week_end', to_char(v_week + 6, 'YYYY-MM-DD'),
    'compiled_count', v_row.missed_count,
    'missed_count', v_live,
    'read_at', v_row.read_at);
end;
$$;

-- Marks the caller's own report for that week read. Someone else's week, or none, is simply
-- { marked: false }: nothing tells the caller whether another person has a report.
create or replace function mark_missed_report_read(p_week_start date)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_me uuid := auth.uid();
  v_n  int;
begin
  if v_me is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  update weekly_missed_reports
     set read_at = now()
   where owner_id = v_me and week_start = p_week_start and read_at is null;
  get diagnostics v_n = row_count;
  return jsonb_build_object('marked', v_n > 0);
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------
revoke all on function missed_report_week(uuid, timestamptz)       from public, anon, authenticated, service_role;
revoke all on function missed_report_doses(uuid, date)             from public, anon, authenticated, service_role;
revoke all on function find_due_missed_reports(timestamptz, int)   from public, anon, authenticated;
revoke all on function compile_missed_report(uuid, timestamptz)    from public, anon, authenticated;
revoke all on function my_missed_report()                          from public, anon;
revoke all on function mark_missed_report_read(date)               from public, anon;

grant execute on function find_due_missed_reports(timestamptz, int) to service_role;
grant execute on function compile_missed_report(uuid, timestamptz)  to service_role;
grant execute on function my_missed_report()                        to authenticated;
grant execute on function mark_missed_report_read(date)             to authenticated;
