-- Medify — iteration 6, migration 2: Record RPCs (plan D2; fixes C38, C41)
--
-- The Record tab reads only through these four functions. Each one works out whose record it
-- is with record_owner (the caller's own, or a primary user's through an active pairing, FR-25),
-- validates its arguments (MDV01), and aggregates on the server in the owner's timezone.
-- All are read-only and STABLE. record_trend is owner only: it takes no pairing.

-- {display_name, timezone, local_today, earliest_day, medicines:[{id,name,dosage,is_stopped}]}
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
      select to_char(min(d.scheduled_for at time zone v_tz)::date, 'YYYY-MM-DD')
        from dose_events d join medications m on m.id = d.medication_id
       where d.owner_id = v_owner and not m.is_as_needed),
    'medicines', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', m.id, 'name', m.name, 'dosage', m.dosage, 'is_stopped', m.stopped_at is not null)
             order by m.name, m.id)
        from medications m
       where m.owner_id = v_owner
         and not m.is_as_needed
         and exists (select 1 from dose_events d where d.medication_id = m.id)), '[]'::jsonb));
end;
$$;

-- Totals, per medicine (by name) and per day and part of day, for [p_from, p_to].
create or replace function record_summary(p_from date, p_to date, p_pairing_id uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_owner uuid := record_owner(p_pairing_id);
  v_tz    text;
begin
  perform record_check_range(p_from, p_to);
  select coalesce(p.timezone, 'Asia/Manila') into v_tz from profiles p where p.id = v_owner;
  v_tz := coalesce(v_tz, 'Asia/Manila');

  return (
    with r as (select * from record_doses(v_owner, p_from, p_to))
    select jsonb_build_object(
      'from', to_char(p_from, 'YYYY-MM-DD'),
      'to', to_char(p_to, 'YYYY-MM-DD'),
      'timezone', v_tz,
      'generated_local', to_char(now() at time zone v_tz, 'YYYY-MM-DD"T"HH24:MI'),
      'totals', (
        select jsonb_build_object(
          'on_time', count(*) filter (where r.outcome = 'on_time'),
          'late', count(*) filter (where r.outcome = 'late'),
          'skipped', count(*) filter (where r.outcome = 'skipped'),
          'not_confirmed', count(*) filter (where r.outcome = 'not_confirmed'))
          from r),
      'by_medicine', coalesce((
        select jsonb_agg(to_jsonb(b) order by b.name, b.medication_id)
          from (
            select r.medication_id, m.name, m.dosage,
                   count(*) filter (where r.outcome = 'on_time')       as on_time,
                   count(*) filter (where r.outcome = 'late')          as late,
                   count(*) filter (where r.outcome = 'skipped')       as skipped,
                   count(*) filter (where r.outcome = 'not_confirmed') as not_confirmed
              from r join medications m on m.id = r.medication_id
             group by r.medication_id, m.name, m.dosage
          ) b), '[]'::jsonb),
      'cells', coalesce((
        select jsonb_agg(to_jsonb(c) - 'ord' order by c.day, c.ord)
          from (
            select to_char(r.local_day, 'YYYY-MM-DD') as day, r.period,
                   array_position(array['morning', 'afternoon', 'evening'], r.period) as ord,
                   count(*) filter (where r.outcome = 'on_time')       as on_time,
                   count(*) filter (where r.outcome = 'late')          as late,
                   count(*) filter (where r.outcome = 'skipped')       as skipped,
                   count(*) filter (where r.outcome = 'not_confirmed') as not_confirmed
              from r
             group by r.local_day, r.period
          ) c), '[]'::jsonb))
  );
end;
$$;

-- One page of decided doses: filters, a literal search, a stable sort, and the total.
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
  if p_outcome is not null and p_outcome not in ('on_time', 'late', 'skipped', 'not_confirmed')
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
      select r.* from record_doses(v_owner, p_from, p_to) r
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
                 array_position(array['not_confirmed', 'late', 'skipped', 'on_time'], f.outcome) end asc,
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

-- The caller's own trend per medicine, in week (span up to 91 days) or month buckets.
-- Only buckets with data are returned; the app fills the gaps.
create or replace function record_trend(p_from date, p_to date, p_bucket text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_owner uuid := record_owner(null);
begin
  perform record_check_range(p_from, p_to);
  if p_bucket is null or p_bucket not in ('week', 'month')
     or (p_bucket = 'week' and p_to - p_from > 91) then
    raise exception 'invalid trend bucket' using errcode = 'MDV01';
  end if;

  return coalesce((
    select jsonb_agg(jsonb_build_object('medication_id', s.medication_id, 'name', s.name,
                                        'points', s.points)
                     order by s.name, s.medication_id)
      from (
        select b.medication_id, b.name,
               jsonb_agg(jsonb_build_object(
                 'start', to_char(b.start, 'YYYY-MM-DD'),
                 'on_time', b.on_time, 'late', b.late,
                 'skipped', b.skipped, 'not_confirmed', b.not_confirmed) order by b.start) as points
          from (
            -- date_trunc on an explicit timestamp: a bare date would resolve to timestamptz
            -- and be truncated in the session's timezone.
            select r.medication_id, r.medication_name as name,
                   date_trunc(p_bucket, r.local_day::timestamp)::date as start,
                   count(*) filter (where r.outcome = 'on_time')       as on_time,
                   count(*) filter (where r.outcome = 'late')          as late,
                   count(*) filter (where r.outcome = 'skipped')       as skipped,
                   count(*) filter (where r.outcome = 'not_confirmed') as not_confirmed
              from record_doses(v_owner, p_from, p_to) r
             group by r.medication_id, r.medication_name, 3
          ) b
         group by b.medication_id, b.name
      ) s), '[]'::jsonb);
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants: the four RPCs for signed-in users; the helpers stay with nobody.
-- ---------------------------------------------------------------------------
revoke all on function record_context(uuid)                                            from public, anon;
revoke all on function record_summary(date, date, uuid)                                from public, anon;
revoke all on function record_history(date, date, uuid, text, text, text, int, int, uuid) from public, anon;
revoke all on function record_trend(date, date, text)                                  from public, anon;

grant execute on function record_context(uuid)                                            to authenticated;
grant execute on function record_summary(date, date, uuid)                                to authenticated;
grant execute on function record_history(date, date, uuid, text, text, text, int, int, uuid) to authenticated;
grant execute on function record_trend(date, date, text)                                  to authenticated;
