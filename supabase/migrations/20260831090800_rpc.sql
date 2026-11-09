-- Medify — 0009 Remote procedures
--
-- The operations below are exposed as functions rather than as direct table
-- writes for one of two reasons: either they enforce a rule that must not be
-- bypassable by writing a different client (the duplicate-entry guard), or they
-- must succeed or fail as a whole (saving a medication together with its
-- schedule).
--
-- Each is security definer and performs its own ownership check, so it can
-- never be used to reach another account's data.

-- Custom SQLSTATEs. The clients map these to plain-language messages stating
-- what happened and what the user can do next (NFR-04); no code is ever shown.
--   MDG01  duplicate-entry guard is active for this medication
--   MDO01  record not found, or not owned by the caller
--   MDS01  dose has already been confirmed or skipped
--   MDV01  submitted medication payload is not valid

-- ---------------------------------------------------------------------------
-- Dose confirmation (FR-17, FR-19, FR-20, FR-21)
-- ---------------------------------------------------------------------------

create or replace function confirm_dose(
  p_dose_event_id      uuid,
  p_source             dose_source   default 'web',
  p_client_recorded_at timestamptz   default null
)
returns dose_events
language plpgsql
security definer
set search_path = public
as $$
declare
  v_dose        dose_events;
  v_guard_until timestamptz;
  v_last_at     timestamptz;
  v_result      dose_events;
begin
  select * into v_dose
  from dose_events
  where id = p_dose_event_id and owner_id = auth.uid();

  if not found then
    raise exception 'dose not found' using errcode = 'MDO01';
  end if;

  if v_dose.status = 'confirmed' then
    -- Idempotent: a retried offline confirmation of the same dose is not an
    -- error, and must not be reported as one (NFR-12).
    return v_dose;
  end if;

  if v_dose.status = 'skipped' then
    raise exception 'dose already recorded as skipped' using errcode = 'MDS01';
  end if;

  -- The guard is evaluated against the medication, not the individual dose:
  -- while it holds, no further confirmation for that medication is recorded,
  -- and the user is shown when the last one was logged instead (FR-19).
  select c.confirmed_at, guard_until(c.id)
    into v_last_at, v_guard_until
  from dose_events c
  where c.medication_id = v_dose.medication_id
    and c.status = 'confirmed'
  order by c.confirmed_at desc
  limit 1;

  if v_guard_until is not null and v_guard_until > now() then
    raise exception 'already logged at %', v_last_at
      using errcode = 'MDG01',
            detail  = v_last_at::text,
            hint    = v_guard_until::text;
  end if;

  update dose_events
     set status             = 'confirmed',
         confirmed_at       = now(),
         source             = p_source,
         client_recorded_at = coalesce(p_client_recorded_at, now())
   where id = p_dose_event_id
  returning * into v_result;

  return v_result;
end;
$$;

comment on function confirm_dose is
  'Records a dose as taken. Enforces the duplicate-entry guard server-side so it cannot be bypassed by a different client (FR-19).';

-- ---------------------------------------------------------------------------
-- Deliberate skip (FR-18)
-- ---------------------------------------------------------------------------

-- A deliberate skip is a distinct status from an unconfirmed dose. It keeps the
-- adherence report accurate and suppresses the companion alert for that dose,
-- since an omission the user has recorded does not require a check-in.
create or replace function skip_dose(p_dose_event_id uuid)
returns dose_events
language plpgsql
security definer
set search_path = public
as $$
declare
  v_dose   dose_events;
  v_result dose_events;
begin
  select * into v_dose
  from dose_events
  where id = p_dose_event_id and owner_id = auth.uid();

  if not found then
    raise exception 'dose not found' using errcode = 'MDO01';
  end if;

  if v_dose.status = 'skipped' then
    return v_dose;
  end if;

  if v_dose.status = 'confirmed' then
    raise exception 'dose already confirmed' using errcode = 'MDS01';
  end if;

  update dose_events
     set status     = 'skipped',
         skipped_at = now()
   where id = p_dose_event_id
  returning * into v_result;

  return v_result;
end;
$$;

-- ---------------------------------------------------------------------------
-- Saving a medication with its schedule (FR-07 .. FR-16)
-- ---------------------------------------------------------------------------

-- A medication and the schedule that generates its doses are one thing to the
-- user and must be one write to the database. Creating a medication with no
-- schedule entries would produce a record that never generates a dose and
-- therefore never alerts anyone.
create or replace function save_medication(p_payload jsonb)
returns medications
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id           uuid := nullif(p_payload ->> 'id', '')::uuid;
  v_owner        uuid := auth.uid();
  v_regimen      regimen_type := (p_payload ->> 'regimen_type')::regimen_type;
  v_as_needed    boolean := coalesce((p_payload ->> 'is_as_needed')::boolean, false);
  v_med          medications;
  v_entry        jsonb;
  v_step         jsonb;
  v_entry_count  int := 0;
  v_tz           text;
  v_today        date;
begin
  if v_owner is null then
    raise exception 'authentication required' using errcode = 'MDO01';
  end if;

  -- "Today" means the user's calendar day, not the server's. The database
  -- session runs in UTC, so current_date can be a day behind a user in
  -- Asia/Manila and a day ahead of one west of UTC — where it would skip the
  -- first day of their regimen entirely. Dose generation already works in the
  -- owner's zone, and the default start date has to agree with it.
  select p.timezone into v_tz from profiles p where p.id = v_owner;
  v_today := (now() at time zone coalesce(v_tz, 'Asia/Manila'))::date;

  -- A scheduled medication must carry at least one schedule entry; an
  -- as-needed medication carries none by definition.
  v_entry_count := coalesce(jsonb_array_length(p_payload -> 'schedule_entries'), 0);
  if not v_as_needed and v_regimen <> 'interval' and v_entry_count = 0 then
    raise exception 'a scheduled medication needs at least one time'
      using errcode = 'MDV01';
  end if;

  if v_regimen = 'tapering'
     and coalesce(jsonb_array_length(p_payload -> 'regimen_steps'), 0) = 0 then
    raise exception 'a tapering regimen needs at least one step'
      using errcode = 'MDV01';
  end if;

  if v_id is null then
    insert into medications (
      owner_id, name, dosage, form, regimen_type, priority, meal_requirement,
      is_as_needed, disclose_name_in_alerts, interval_hours, interval_anchor_time,
      starts_on, ends_on
    )
    values (
      v_owner,
      p_payload ->> 'name',
      p_payload ->> 'dosage',
      nullif(p_payload ->> 'form', ''),
      v_regimen,
      coalesce((p_payload ->> 'priority')::priority_level, 'medium'),
      coalesce((p_payload ->> 'meal_requirement')::meal_requirement, 'none'),
      v_as_needed,
      coalesce((p_payload ->> 'disclose_name_in_alerts')::boolean, false),
      nullif(p_payload ->> 'interval_hours', '')::smallint,
      nullif(p_payload ->> 'interval_anchor_time', '')::time,
      coalesce(nullif(p_payload ->> 'starts_on', '')::date, v_today),
      nullif(p_payload ->> 'ends_on', '')::date
    )
    returning * into v_med;
  else
    update medications
       set name                    = p_payload ->> 'name',
           dosage                  = p_payload ->> 'dosage',
           form                    = nullif(p_payload ->> 'form', ''),
           regimen_type            = v_regimen,
           priority                = coalesce((p_payload ->> 'priority')::priority_level, 'medium'),
           meal_requirement        = coalesce((p_payload ->> 'meal_requirement')::meal_requirement, 'none'),
           is_as_needed            = v_as_needed,
           disclose_name_in_alerts = coalesce((p_payload ->> 'disclose_name_in_alerts')::boolean, false),
           interval_hours          = nullif(p_payload ->> 'interval_hours', '')::smallint,
           interval_anchor_time    = nullif(p_payload ->> 'interval_anchor_time', '')::time,
           starts_on               = coalesce(nullif(p_payload ->> 'starts_on', '')::date, starts_on),
           ends_on                 = nullif(p_payload ->> 'ends_on', '')::date,
           is_active               = coalesce((p_payload ->> 'is_active')::boolean, is_active)
     where id = v_id and owner_id = v_owner
    returning * into v_med;

    if not found then
      raise exception 'medication not found' using errcode = 'MDO01';
    end if;

    delete from schedule_entries where medication_id = v_med.id;
    delete from regimen_steps    where medication_id = v_med.id;
  end if;

  for v_entry in
    select * from jsonb_array_elements(coalesce(p_payload -> 'schedule_entries', '[]'::jsonb))
  loop
    insert into schedule_entries (medication_id, kind, clock_time, window_name)
    values (
      v_med.id,
      (v_entry ->> 'kind')::schedule_kind,
      nullif(v_entry ->> 'clock_time', '')::time,
      nullif(v_entry ->> 'window_name', '')::time_window
    );
  end loop;

  for v_step in
    select * from jsonb_array_elements(coalesce(p_payload -> 'regimen_steps', '[]'::jsonb))
  loop
    insert into regimen_steps (medication_id, step_index, dosage, starts_on, ends_on)
    values (
      v_med.id,
      (v_step ->> 'step_index')::smallint,
      v_step ->> 'dosage',
      (v_step ->> 'starts_on')::date,
      (v_step ->> 'ends_on')::date
    );
  end loop;

  -- The schedule the user just described becomes concrete doses immediately,
  -- so the day's list reflects the edit without waiting for a server pass.
  perform regenerate_dose_events(v_med.id);

  return v_med;
end;
$$;

-- ---------------------------------------------------------------------------
-- Refill (FR-38)
-- ---------------------------------------------------------------------------

create or replace function record_refill(
  p_medication_id uuid,
  p_units         numeric
)
returns inventory
language plpgsql
security definer
set search_path = public
as $$
declare
  v_result inventory;
begin
  if not exists (
    select 1 from medications m
    where m.id = p_medication_id and m.owner_id = auth.uid()
  ) then
    raise exception 'medication not found' using errcode = 'MDO01';
  end if;

  if p_units is null or p_units < 0 then
    raise exception 'refill amount must be zero or more' using errcode = 'MDV01';
  end if;

  update inventory
     set remaining_units       = p_units,
         last_refill_at        = now(),
         low_stock_notified_at = null
   where medication_id = p_medication_id
  returning * into v_result;

  insert into inventory_transactions (medication_id, delta, reason)
  values (p_medication_id, p_units, 'refill');

  return v_result;
end;
$$;

-- ---------------------------------------------------------------------------
-- Account erasure (FR-05, FR-06)
-- ---------------------------------------------------------------------------

-- Gives effect to the right of erasure under Republic Act No. 10173. Deletion
-- removes the account's own records and terminates any pairings it holds in
-- either direction, by cascade from auth.users.
create or replace function delete_my_account()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'authentication required' using errcode = 'MDO01';
  end if;

  -- Queue the notice to every account on the other side of a live pairing
  -- before the cascade removes the pairing rows, so that a companion is not
  -- left believing they are still receiving alerts for this account (FR-06).
  insert into notification_dispatches (kind, account_id, reference_time)
  select 'pairing', p.companion_id, now()
  from pairings p
  where p.primary_user_id = v_uid
    and p.companion_id is not null
    and p.status in ('active', 'paused')

  union all

  select 'pairing', p.primary_user_id, now()
  from pairings p
  where p.companion_id = v_uid
    and p.status in ('active', 'paused');

  delete from auth.users where id = v_uid;
end;
$$;

-- ---------------------------------------------------------------------------
-- Execution grants
-- ---------------------------------------------------------------------------

revoke all on function confirm_dose(uuid, dose_source, timestamptz)  from public, anon;
revoke all on function skip_dose(uuid)                               from public, anon;
revoke all on function save_medication(jsonb)                        from public, anon;
revoke all on function record_refill(uuid, numeric)                  from public, anon;
revoke all on function delete_my_account()                           from public, anon;
revoke all on function regenerate_dose_events(uuid, int)             from public, anon;

grant execute on function confirm_dose(uuid, dose_source, timestamptz) to authenticated;
grant execute on function skip_dose(uuid)                             to authenticated;
grant execute on function save_medication(jsonb)                      to authenticated;
grant execute on function record_refill(uuid, numeric)                to authenticated;
grant execute on function delete_my_account()                         to authenticated;
grant execute on function regenerate_dose_events(uuid, int)           to authenticated;
