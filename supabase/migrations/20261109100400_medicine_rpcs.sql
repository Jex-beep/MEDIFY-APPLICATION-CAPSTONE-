-- Medify — iteration 3, migration 5: medicine RPCs (plan D5)
--
-- save_medicine replaces save_medication (C4): an edit after today's doses
-- began starts tomorrow, so it never creates a second dose on the same day
-- (it-2 D4), and doses already over before an add are never created (D6).
-- preview_medicine_change tells the form the same answer without writing.
-- Stop and Start again are in 20261109100410_medicine_stop_start.sql.
--
-- Custom SQLSTATEs used here:
--   MDO01  medicine not found, or not owned by the caller
--   MDV01  the payload is not valid

create or replace function is_day_key(p_value text)
returns boolean
language plpgsql
immutable
as $$
begin
  if p_value is null or p_value !~ '^\d{4}-\d{2}-\d{2}$' then
    return false;
  end if;
  return to_char(p_value::date, 'YYYY-MM-DD') = p_value;
exception when others then
  return false;
end;
$$;

-- Throws MDV01 for anything the client's validateMedicineInput would reject.
create or replace function validate_medicine_payload(p jsonb, p_today date)
returns void
language plpgsql
immutable
as $$
declare
  r      jsonb := p -> 'regimen';
  v_type text  := r ->> 'type';
  v_keys text[];
  v_bad  boolean;
begin
  if length(btrim(coalesce(p ->> 'name', ''))) not between 1 and 80
     or length(btrim(coalesce(p ->> 'dosage', ''))) not between 1 and 40
     or btrim(coalesce(p ->> 'dosage', '')) !~ '\d'
     or length(btrim(coalesce(p ->> 'form', ''))) > 30
     or coalesce(p ->> 'meal_requirement', '') not in ('before_meal', 'after_meal', 'none')
     or coalesce(p ->> 'priority', '') not in ('low', 'medium', 'high')
     or coalesce(v_type, '') not in ('daily', 'alternateDay', 'tapering', 'interval', 'asNeeded') then
    raise exception 'invalid medicine details' using errcode = 'MDV01';
  end if;

  if v_type = 'interval' then
    if coalesce(r ->> 'intervalHours', '') not in ('4', '6', '8')
       or coalesce(r ->> 'firstDoseTime', '') !~ '^([01]\d|2[0-3]):[0-5]\d$' then
      raise exception 'invalid interval regimen' using errcode = 'MDV01';
    end if;
    return;
  end if;
  if v_type = 'asNeeded' then
    return;
  end if;

  if jsonb_typeof(r -> 'slots') is distinct from 'array'
     or jsonb_array_length(r -> 'slots') not between 1 and 8 then
    raise exception 'a schedule needs 1 to 8 times' using errcode = 'MDV01';
  end if;
  select array_agg(coalesce(s -> 'timing' ->> 'time', s -> 'timing' ->> 'window')),
         bool_or(not (
           (s -> 'timing' ->> 'kind' = 'fixed'
              and coalesce(s -> 'timing' ->> 'time', '') ~ '^([01]\d|2[0-3]):[0-5]\d$')
           or (s -> 'timing' ->> 'kind' = 'window'
              and coalesce(s -> 'timing' ->> 'window', '') in ('morning', 'afternoon', 'evening'))))
    into v_keys, v_bad
  from jsonb_array_elements(r -> 'slots') s;
  if v_bad or cardinality(v_keys) <> (select count(distinct k) from unnest(v_keys) k) then
    raise exception 'invalid or repeated times' using errcode = 'MDV01';
  end if;

  if v_type = 'alternateDay' and (
       not is_day_key(r ->> 'startDate')
       or (r ->> 'startDate')::date not between p_today - 90 and p_today + 365) then
    raise exception 'invalid alternate-day start' using errcode = 'MDV01';
  end if;

  if v_type = 'tapering' then
    if jsonb_typeof(r -> 'steps') is distinct from 'array'
       or jsonb_array_length(r -> 'steps') not between 1 and 10 then
      raise exception 'a reducing dose needs 1 to 10 steps' using errcode = 'MDV01';
    end if;
    if exists (
      select 1 from jsonb_array_elements(r -> 'steps') s
      where not is_day_key(s ->> 'startDate') or not is_day_key(s ->> 'endDate')
         or (s ->> 'endDate')::date < (s ->> 'startDate')::date
         or length(btrim(coalesce(s ->> 'dosage', ''))) not between 1 and 40
         or btrim(coalesce(s ->> 'dosage', '')) !~ '\d') then
      raise exception 'invalid reducing-dose step' using errcode = 'MDV01';
    end if;
  end if;
end;
$$;

-- Replaces a medicine's schedule rows and regimen columns with p_regimen.
create or replace function write_medicine_regimen(p_med uuid, p_regimen jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_type text := p_regimen ->> 'type';
begin
  delete from schedule_entries where medication_id = p_med;
  delete from regimen_steps where medication_id = p_med;

  update medications
     set regimen_type = case v_type
                          when 'alternateDay' then 'alternate_day'
                          when 'tapering' then 'tapering'
                          when 'interval' then 'interval'
                          else 'daily'
                        end::regimen_type,
         is_as_needed = v_type = 'asNeeded',
         interval_hours = case when v_type = 'interval'
                            then (p_regimen ->> 'intervalHours')::smallint end,
         interval_anchor_time = case when v_type = 'interval'
                                  then (p_regimen ->> 'firstDoseTime')::time end
   where id = p_med;

  if v_type in ('daily', 'alternateDay', 'tapering') then
    insert into schedule_entries (medication_id, kind, clock_time, window_name)
    select p_med,
           case when s -> 'timing' ->> 'kind' = 'fixed' then 'clock' else 'window' end::schedule_kind,
           (s -> 'timing' ->> 'time')::time,
           (s -> 'timing' ->> 'window')::time_window
    from jsonb_array_elements(p_regimen -> 'slots') s;
  end if;

  if v_type = 'tapering' then
    insert into regimen_steps (medication_id, step_index, dosage, starts_on, ends_on)
    select p_med, (s.idx - 1)::smallint, btrim(s.step ->> 'dosage'),
           (s.step ->> 'startDate')::date, (s.step ->> 'endDate')::date
    from jsonb_array_elements(p_regimen -> 'steps') with ordinality as s (step, idx);
  end if;
end;
$$;

create or replace function record_regimen_version(p_med uuid, p_effective timestamptz)
returns void
language sql
security definer
set search_path = public
as $$
  insert into medication_regimen_versions (medication_id, owner_id, effective_from, priority, regimen)
  select m.id, m.owner_id, p_effective, m.priority, medication_regimen_json(m.id)
  from medications m where m.id = p_med;
$$;

create or replace function medicine_save_result(p_med uuid, p_tomorrow boolean)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'medication_id', p_med,
    'changes_start_tomorrow', p_tomorrow,
    'next_dose_at', (select min(d.scheduled_for) from dose_events d
                      where d.medication_id = p_med and d.status = 'pending'
                        and coalesce(d.window_ends_at, d.scheduled_for) >= now()));
$$;

create or replace function save_medicine(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner     uuid := auth.uid();
  v_tz        text;
  v_today     date;
  v_regimen   jsonb := p_payload -> 'regimen';
  v_id        uuid;
  m           medications;
  v_started   boolean;
  v_effective timestamptz := now();
begin
  if v_owner is null then
    raise exception 'authentication required' using errcode = 'MDO01';
  end if;
  v_tz := owner_timezone(v_owner);
  v_today := (now() at time zone v_tz)::date;
  perform validate_medicine_payload(p_payload, v_today);

  if coalesce(p_payload ->> 'id', '') = '' then
    insert into medications (owner_id, name, dosage, form, regimen_type, priority,
                             meal_requirement, starts_on, regimen_effective_from)
    values (v_owner, btrim(p_payload ->> 'name'), btrim(p_payload ->> 'dosage'),
            nullif(btrim(coalesce(p_payload ->> 'form', '')), ''), 'daily',
            (p_payload ->> 'priority')::priority_level,
            (p_payload ->> 'meal_requirement')::meal_requirement,
            case when v_regimen ->> 'type' = 'alternateDay'
              then (v_regimen ->> 'startDate')::date else v_today end,
            now())
    returning id into v_id;
    perform write_medicine_regimen(v_id, v_regimen);
    perform record_regimen_version(v_id, now());
    perform generate_dose_events(v_id, true);
    return medicine_save_result(v_id, false);
  end if;

  if p_payload ->> 'id' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    raise exception 'medication not found' using errcode = 'MDO01';
  end if;
  select * into m from medications
   where id = (p_payload ->> 'id')::uuid and owner_id = v_owner
   for update;
  if not found then
    raise exception 'medication not found' using errcode = 'MDO01';
  end if;

  -- Name, amount, form and meal instruction apply at once.
  update medications
     set name = btrim(p_payload ->> 'name'),
         dosage = btrim(p_payload ->> 'dosage'),
         form = nullif(btrim(coalesce(p_payload ->> 'form', '')), ''),
         meal_requirement = (p_payload ->> 'meal_requirement')::meal_requirement
   where id = m.id;

  if canonical_regimen(v_regimen) = canonical_regimen(medication_regimen_json(m.id))
     and m.priority::text = p_payload ->> 'priority' then
    return medicine_save_result(m.id, false);
  end if;

  -- An edit after today's doses began starts tomorrow (it-2 D4).
  v_started := today_has_started(m.id, now());
  if v_started then
    v_effective := (date_trunc('day', now() at time zone v_tz) + interval '1 day') at time zone v_tz;
  end if;

  delete from medication_regimen_versions where medication_id = m.id and effective_from > now();
  perform write_medicine_regimen(m.id, v_regimen);
  update medications
     set priority = (p_payload ->> 'priority')::priority_level,
         regimen_effective_from = v_effective,
         starts_on = case when v_regimen ->> 'type' = 'alternateDay'
                       then (v_regimen ->> 'startDate')::date
                       else (v_effective at time zone v_tz)::date end
   where id = m.id;
  perform record_regimen_version(m.id, v_effective);
  if m.stopped_at is null then
    perform generate_dose_events(m.id, true);
  end if;
  return medicine_save_result(m.id, v_started);
end;
$$;

-- Whether saving this edit now would start the new times tomorrow. Writes nothing.
create or replace function preview_medicine_change(p_medication_id uuid, p_payload jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  m medications;
begin
  select * into m from medications where id = p_medication_id and owner_id = auth.uid();
  if not found then
    raise exception 'medication not found' using errcode = 'MDO01';
  end if;
  return jsonb_build_object('changes_start_tomorrow',
    (canonical_regimen(p_payload -> 'regimen') <> canonical_regimen(medication_regimen_json(m.id))
      or m.priority::text is distinct from p_payload ->> 'priority')
    and today_has_started(m.id, now()));
end;
$$;

revoke all on function is_day_key(text)                          from public, anon;
revoke all on function validate_medicine_payload(jsonb, date)    from public, anon, authenticated;
revoke all on function write_medicine_regimen(uuid, jsonb)       from public, anon, authenticated;
revoke all on function record_regimen_version(uuid, timestamptz) from public, anon, authenticated;
revoke all on function medicine_save_result(uuid, boolean)       from public, anon, authenticated;
revoke all on function save_medicine(jsonb)                      from public, anon;
revoke all on function preview_medicine_change(uuid, jsonb)      from public, anon;

grant execute on function save_medicine(jsonb)                 to authenticated;
grant execute on function preview_medicine_change(uuid, jsonb) to authenticated;
