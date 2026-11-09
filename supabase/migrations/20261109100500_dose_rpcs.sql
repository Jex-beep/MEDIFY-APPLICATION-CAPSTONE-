-- Medify — iteration 3, migration 6: dose RPCs (plan D8)
--
-- Fixes C1 (confirm_dose had no opens-at check, no late deadline, confirmed a
-- missed dose as plain "confirmed", returned success on a re-confirm, and took
-- no lock, so two devices could confirm two doses of one medicine inside the
-- guard), C2 (skip_dose could skip a missed or future dose) and C3 (no Undo).
--
-- Every write locks the medicine row first. That lock serialises confirm, skip
-- and withdraw of the same medicine across devices, which is what makes the
-- duplicate-entry guard hold under concurrency (blocking for dose safety).
--
-- Custom SQLSTATEs (the client maps them to plain language, plan D12):
--   MDO01  dose not found, or not owned by the caller
--   MDO02  the medicine is stopped
--   MDS01  already skipped / cannot be skipped now
--   MDS02  already confirmed (detail = confirmed_at)
--   MDN01  not open yet (hint = opens_at)
--   MDL01  the late-confirmation window has closed
--   MDL02  the dose is late; confirm it with p_late = true
--   MDG01  the same medicine's guard is active (detail = logged at, hint = until)
--   MDU01  Undo is no longer available

drop function if exists confirm_dose(uuid, dose_source, timestamptz);
drop function if exists skip_dose(uuid);

-- ISO 8601 in UTC, for error detail / hint fields the client parses.
create or replace function iso_utc(p_at timestamptz)
returns text
language sql
immutable
as $$
  select to_char(p_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
$$;

-- Loads the caller's dose for a write, holding the medicine and dose locks.
create or replace function lock_dose_for_write(p_dose_event_id uuid)
returns dose_events
language plpgsql
security definer
set search_path = public
as $$
declare
  d         dose_events;
  v_stopped timestamptz;
begin
  select * into d from dose_events where id = p_dose_event_id and owner_id = auth.uid();
  if not found then
    raise exception 'dose not found' using errcode = 'MDO01';
  end if;
  select m.stopped_at into v_stopped from medications m where m.id = d.medication_id for update;
  select * into d from dose_events where id = p_dose_event_id for update;
  if v_stopped is not null then
    raise exception 'medicine is stopped' using errcode = 'MDO02';
  end if;
  return d;
end;
$$;

-- Raises MDG01 while another dose of the same medicine is inside its guard.
create or replace function assert_no_active_guard(d dose_events)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_at    timestamptz;
  v_until timestamptz;
begin
  select c.confirmed_at, guard_until(c.id) into v_at, v_until
  from dose_events c
  where c.medication_id = d.medication_id and c.status = 'confirmed' and c.id <> d.id
  order by c.confirmed_at desc
  limit 1;
  if v_until is not null and v_until > now() then
    raise exception 'already logged' using errcode = 'MDG01',
      detail = iso_utc(v_at), hint = iso_utc(v_until);
  end if;
end;
$$;

create or replace function confirm_dose(
  p_dose_event_id      uuid,
  p_late               boolean     default false,
  p_source             dose_source default 'web',
  p_client_recorded_at timestamptz default null
)
returns dose_events
language plpgsql
security definer
set search_path = public
as $$
declare
  d          dose_events;
  v_late     boolean;
  v_deadline timestamptz;
begin
  d := lock_dose_for_write(p_dose_event_id);

  if d.status = 'confirmed' then
    raise exception 'already confirmed' using errcode = 'MDS02', detail = iso_utc(d.confirmed_at);
  end if;
  if d.status = 'skipped' then
    raise exception 'already skipped' using errcode = 'MDS01';
  end if;
  if now() < dose_opens_at(d) then
    raise exception 'not open yet' using errcode = 'MDN01', hint = iso_utc(dose_opens_at(d));
  end if;

  v_late := d.status = 'missed' or (d.withdrawn_at is null and now() >= grace_deadline(d));
  v_deadline := dose_late_deadline(d);
  if d.withdrawn_at is not null and now() >= v_deadline then
    raise exception 'too late' using errcode = 'MDL01';
  end if;
  if v_late and not coalesce(p_late, false) then
    raise exception 'dose is late' using errcode = 'MDL02';
  end if;
  if v_late and now() >= v_deadline then
    raise exception 'too late' using errcode = 'MDL01';
  end if;

  perform assert_no_active_guard(d);

  update dose_events
     set status             = 'confirmed',
         confirmed_at       = now(),
         confirmed_late     = v_late,
         source             = coalesce(p_source, 'web'),
         client_recorded_at = coalesce(p_client_recorded_at, now())
   where id = d.id
  returning * into d;
  return d;
end;
$$;

comment on function confirm_dose(uuid, boolean, dose_source, timestamptz) is
  'Records a dose as taken (FR-17). Enforces opens-at, the late deadline and the per-medicine guard server-side (FR-19, FR-20d, FR-30b).';

-- A deliberate skip is allowed only while the dose is due (FR-18): an alert
-- that has already fired cannot be silenced afterwards.
create or replace function skip_dose(p_dose_event_id uuid)
returns dose_events
language plpgsql
security definer
set search_path = public
as $$
declare
  d dose_events;
begin
  d := lock_dose_for_write(p_dose_event_id);

  if d.status <> 'pending' then
    raise exception 'cannot be skipped' using errcode = 'MDS01';
  end if;
  if now() < dose_opens_at(d) then
    raise exception 'not open yet' using errcode = 'MDN01', hint = iso_utc(dose_opens_at(d));
  end if;
  if not (now() < grace_deadline(d)
          or (d.withdrawn_at is not null and now() < dose_late_deadline(d))) then
    raise exception 'cannot be skipped' using errcode = 'MDS01';
  end if;

  perform assert_no_active_guard(d);

  update dose_events
     set status = 'skipped', skipped_at = now()
   where id = d.id
  returning * into d;
  return d;
end;
$$;

-- Undo (FR-21a): only an on-time confirmation, only while its guard runs.
-- The history trigger records is_withdrawal and the inventory trigger adds 1.
create or replace function withdraw_dose(p_dose_event_id uuid)
returns dose_events
language plpgsql
security definer
set search_path = public
as $$
declare
  d dose_events;
begin
  d := lock_dose_for_write(p_dose_event_id);

  if not (d.status = 'confirmed' and not d.confirmed_late
          and coalesce(guard_until(d.id) > now(), false)) then
    raise exception 'undo expired' using errcode = 'MDU01';
  end if;

  update dose_events
     set status             = 'pending',
         confirmed_at       = null,
         source             = null,
         client_recorded_at = null,
         withdrawn_at       = now()
   where id = d.id
  returning * into d;
  return d;
end;
$$;

revoke all on function iso_utc(timestamptz)                from public, anon;
revoke all on function lock_dose_for_write(uuid)           from public, anon, authenticated;
revoke all on function assert_no_active_guard(dose_events) from public, anon, authenticated;
revoke all on function confirm_dose(uuid, boolean, dose_source, timestamptz) from public, anon;
revoke all on function skip_dose(uuid)                     from public, anon;
revoke all on function withdraw_dose(uuid)                 from public, anon;

grant execute on function confirm_dose(uuid, boolean, dose_source, timestamptz) to authenticated;
grant execute on function skip_dose(uuid)     to authenticated;
grant execute on function withdraw_dose(uuid) to authenticated;
