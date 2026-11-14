-- Medify — iteration 9, migration 2: intakes in Record History, and the switch to as-needed
-- (plan D6, D8)
--
-- D6 (C69): as-needed intakes appear in Record -> History with the outcome 'as_needed', for
-- the person and an active companion, and nowhere else: record_summary, record_trend, the PDF
-- and patterns keep reading record_doses only, so adherence never includes an intake.
--
-- D8 (C65): write_medicine_regimen flags a medicine as-needed at once, even when the change
-- starts tomorrow. Today's remaining scheduled doses then lost their duplicate-entry guard and
-- left Record and the companion's view, while the scheduler still alerted about them. A
-- dose_events row is always a scheduled dose (intakes live in as_needed_intakes), so nothing
-- on the dose_events path keys off medications.is_as_needed any more.
--
-- Every function below is replaced with an identical signature and return type, so its
-- grants are unchanged. v_adherence_summary still filters on is_as_needed: it is read only in
-- Studio, never by the app.

-- ---------------------------------------------------------------------------
-- D8. Scheduled doses of a medicine now flagged as-needed
-- ---------------------------------------------------------------------------

-- FR-20c: every scheduled dose is guarded. FR-21 is met because intakes are not dose events.
create or replace function guard_interval_for(p_dose_event_id uuid)
returns interval
language plpgsql
stable
as $$
declare
  v_dose      dose_events;
  v_cap       interval;
  v_next_gap  interval;
begin
  select * into v_dose from dose_events where id = p_dose_event_id;
  if not found then
    return null;
  end if;

  select make_interval(mins => t.guard_cap_minutes) into v_cap
  from system_timing t
  where t.id;

  select min(d.scheduled_for) - v_dose.scheduled_for into v_next_gap
  from dose_events d
  where d.medication_id = v_dose.medication_id
    and d.scheduled_for > v_dose.scheduled_for;

  if v_next_gap is null then
    return v_cap;
  end if;

  return least(v_cap, v_next_gap / 2);
end;
$$;

create or replace function record_doses(
  p_owner uuid,
  p_from  date,
  p_to    date,
  p_now   timestamptz default now()
)
returns table (
  id uuid, medication_id uuid, medication_name text, dosage text, form text,
  scheduled_for timestamptz, local_day date, local_time text, period text,
  schedule_kind schedule_kind, window_name time_window, outcome text,
  confirmed_local_day date, confirmed_local_time text, skipped_local_time text,
  withdrawn_local_time text
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_now   timestamptz := least(coalesce(p_now, now()), now());
  v_tz    text;
  v_start timestamptz;
  v_end   timestamptz;
begin
  select coalesce(p.timezone, 'Asia/Manila') into v_tz from profiles p where p.id = p_owner;
  v_tz := coalesce(v_tz, 'Asia/Manila');
  v_start := p_from::timestamp at time zone v_tz;
  v_end := (p_to + 1)::timestamp at time zone v_tz;

  return query
  select x.id, x.medication_id, x.medication_name, x.dosage, x.form, x.scheduled_for,
         x.loc::date,
         to_char(x.loc, 'HH24:MI'),
         record_period(x.schedule_kind, x.window_name, x.loc),
         x.schedule_kind, x.window_name, x.outcome,
         (x.confirmed_at at time zone v_tz)::date,
         to_char(x.confirmed_at at time zone v_tz, 'HH24:MI'),
         to_char(x.skipped_at at time zone v_tz, 'HH24:MI'),
         to_char(x.withdrawn_at at time zone v_tz, 'HH24:MI')
    from (
      select d.id, d.medication_id, m.name as medication_name,
             coalesce(d.dosage, m.dosage) as dosage, m.form, d.scheduled_for,
             d.scheduled_for at time zone v_tz as loc,
             d.schedule_kind, d.window_name, d.confirmed_at, d.skipped_at, d.withdrawn_at,
             dose_outcome(d, v_now) as outcome
        from dose_events d
        join medications m on m.id = d.medication_id
       -- SECURITY DEFINER bypasses RLS: this owner filter is the only guard.
       where d.owner_id = p_owner
         and d.scheduled_for >= v_start
         and d.scheduled_for < v_end
    ) x
   where x.outcome <> 'open';
end;
$$;

create or replace function companion_day_doses(
  p_pairing_id uuid,
  p_from       timestamptz,
  p_to         timestamptz
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_owner uuid := companion_access_ok(p_pairing_id);
begin
  if p_from is null or p_to is null or p_to <= p_from or p_to - p_from > interval '48 hours' then
    raise exception 'range must be within 48 hours' using errcode = 'MDV01';
  end if;
  -- v_day_doses is security_invoker, and this function runs as its owner, so RLS does not
  -- apply here: the explicit owner_id filter is mandatory and is the only guard.
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', v.id, 'medication_id', v.medication_id, 'medication_name', v.medication_name,
             'dosage', v.dosage, 'scheduled_for', v.scheduled_for, 'window_ends_at', v.window_ends_at,
             'schedule_kind', v.schedule_kind, 'window_name', v.window_name,
             'card_state', v.card_state, 'opens_at', v.opens_at, 'confirmed_at', v.confirmed_at,
             'skipped_at', v.skipped_at, 'confirmed_late', v.confirmed_late)
           order by v.scheduled_for, v.medication_name)
      from v_day_doses v
     where v.owner_id = v_owner
       and v.scheduled_for >= p_from
       and v.scheduled_for < p_to), '[]'::jsonb);
end;
$$;

-- ---------------------------------------------------------------------------
-- D6. Intakes as History rows
-- ---------------------------------------------------------------------------

-- Internal: the same columns as record_doses. Granted to nobody; called only from
-- record_history, after record_owner has checked the caller.
create function record_as_needed_rows(p_owner uuid, p_from date, p_to date)
returns table (
  id uuid, medication_id uuid, medication_name text, dosage text, form text,
  scheduled_for timestamptz, local_day date, local_time text, period text,
  schedule_kind schedule_kind, window_name time_window, outcome text,
  confirmed_local_day date, confirmed_local_time text, skipped_local_time text,
  withdrawn_local_time text
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_tz    text;
  v_start timestamptz;
  v_end   timestamptz;
begin
  select coalesce(p.timezone, 'Asia/Manila') into v_tz from profiles p where p.id = p_owner;
  v_tz := coalesce(v_tz, 'Asia/Manila');
  v_start := p_from::timestamp at time zone v_tz;
  v_end := (p_to + 1)::timestamp at time zone v_tz;

  return query
  select x.id, x.medication_id, x.medication_name, x.dosage, x.form, x.taken_at,
         x.loc::date,
         to_char(x.loc, 'HH24:MI'),
         record_period('clock', null, x.loc),
         'clock'::schedule_kind, null::time_window, 'as_needed'::text,
         x.loc::date,
         to_char(x.loc, 'HH24:MI'),
         null::text, null::text
    from (
      select a.id, a.medication_id, m.name as medication_name, a.dosage, m.form, a.taken_at,
             a.taken_at at time zone v_tz as loc
        from as_needed_intakes a
        join medications m on m.id = a.medication_id
       -- SECURITY DEFINER bypasses RLS: this owner filter is the only guard.
       where a.owner_id = p_owner
         and a.withdrawn_at is null
         and a.taken_at >= v_start
         and a.taken_at < v_end
    ) x;
end;
$$;

revoke all on function record_as_needed_rows(uuid, date, date) from public, anon, authenticated;

create or replace function record_history(
  p_from          date,
  p_to            date,
  p_medication_id uuid,
  p_outcome       text,
  p_search        text,
  p_sort          text,
  p_limit         int,
  p_offset        int,
  p_pairing_id    uuid default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_owner  uuid := record_owner(p_pairing_id);
  v_search text := nullif(btrim(coalesce(p_search, '')), '');
  v_like   text;
begin
  perform record_check_range(p_from, p_to);
  if p_outcome is not null and p_outcome not in ('on_time', 'late', 'skipped', 'not_confirmed', 'as_needed')
     or p_sort is null or p_sort not in ('date_desc', 'date_asc', 'medicine', 'status')
     or p_limit is null or p_limit < 1 or p_limit > 100
     or p_offset is null or p_offset < 0 or p_offset > 5000
     or length(v_search) > 60 then
    raise exception 'invalid history query' using errcode = 'MDV01';
  end if;
  -- The search is literal: \ % and _ are escaped before the ilike.
  v_like := '%' || replace(replace(replace(v_search, '\', '\\'), '%', '\%'), '_', '\_') || '%';

  return (
    with f as (
      select r.* from (
               select * from record_doses(v_owner, p_from, p_to)
               union all
               select * from record_as_needed_rows(v_owner, p_from, p_to)) r
       where (p_medication_id is null or r.medication_id = p_medication_id)
         and (p_outcome is null or r.outcome = p_outcome)
         and (v_search is null or r.medication_name ilike v_like escape '\')
    ),
    page as (
      select f.*, row_number() over (order by
               case when p_sort = 'date_desc' then f.scheduled_for end desc,
               case when p_sort = 'date_asc' then f.scheduled_for end asc,
               case when p_sort = 'medicine' then lower(f.medication_name) end asc,
               case when p_sort = 'status' then
                 array_position(array['not_confirmed', 'late', 'skipped', 'on_time', 'as_needed'], f.outcome) end asc,
               f.scheduled_for desc, f.id) as rn
        from f
    )
    select jsonb_build_object(
      'total', (select count(*) from f),
      'rows', coalesce((
        select jsonb_agg(to_jsonb(p) - 'rn' order by p.rn)
          from page p
         where p.rn > p_offset and p.rn <= p_offset + p_limit), '[]'::jsonb))
  );
end;
$$;

create or replace function record_context(p_pairing_id uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_owner uuid := record_owner(p_pairing_id);
  v_tz    text;
  v_name  text;
begin
  select coalesce(p.timezone, 'Asia/Manila'), p.display_name into v_tz, v_name
    from profiles p where p.id = v_owner;
  v_tz := coalesce(v_tz, 'Asia/Manila');

  -- SECURITY DEFINER bypasses RLS: every owner_id filter below is the only guard.
  return jsonb_build_object(
    'display_name', coalesce(v_name, ''),
    'timezone', v_tz,
    'local_today', to_char((now() at time zone v_tz)::date, 'YYYY-MM-DD'),
    'earliest_day', (
      select to_char(min(x.at at time zone v_tz)::date, 'YYYY-MM-DD')
        from (
          select min(d.scheduled_for) as at from dose_events d where d.owner_id = v_owner
          union all
          select min(a.taken_at) from as_needed_intakes a
           where a.owner_id = v_owner and a.withdrawn_at is null) x),
    'medicines', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', m.id, 'name', m.name, 'dosage', m.dosage, 'is_stopped', m.stopped_at is not null)
             order by m.name, m.id)
        from medications m
       where m.owner_id = v_owner
         and (exists (select 1 from dose_events d where d.medication_id = m.id)
              or exists (select 1 from as_needed_intakes a
                          where a.medication_id = m.id and a.withdrawn_at is null))), '[]'::jsonb));
end;
$$;
