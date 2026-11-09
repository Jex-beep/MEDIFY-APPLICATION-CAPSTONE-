-- Medify — iteration 3, migration 5b: Stop and Start again (plan D7)
--
-- Split from 20261109100400_medicine_rpcs.sql to keep each file small. Fixes
-- C6 (a stop left in-grace pending doses, so the companion was alerted about a
-- stopped medicine; a restart regenerated today's past times, so false alerts)
-- and the iteration-2 "Start again" MUST-FIX: a missed dose is a persisted row
-- that stop and start never delete, and the doses that fell while stopped are
-- removed at stop time and never recreated, because the restart cutoff is now.
--
-- Custom SQLSTATEs added here:
--   MDS03  medicine is already stopped
--   MDS04  medicine is not stopped

-- Stop at p_now: every dose not yet past grace goes, so no alert follows (C6).
-- Doses already past grace stay and still alert (it-2 D3b). Recorded doses stay.
create or replace function medicine_stop(p_medication_id uuid, p_now timestamptz)
returns medications
language plpgsql
security definer
set search_path = public
as $$
declare
  m medications;
begin
  select * into m from medications where id = p_medication_id for update;
  if m.stopped_at is not null then
    raise exception 'already stopped' using errcode = 'MDS03';
  end if;
  update medications set stopped_at = p_now, is_active = false
   where id = p_medication_id returning * into m;
  delete from dose_events d
   where d.medication_id = p_medication_id
     and d.status = 'pending'
     and (d.withdrawn_at is not null or grace_deadline(d) > p_now);
  return m;
end;
$$;

-- Start again at p_now with the latest regimen (D7 [SIGN-OFF, minor]: a pending
-- edit's times apply from now). Doses that fell while stopped never return.
create or replace function medicine_start(p_medication_id uuid, p_now timestamptz)
returns medications
language plpgsql
security definer
set search_path = public
as $$
declare
  m medications;
begin
  select * into m from medications where id = p_medication_id for update;
  if m.stopped_at is null then
    raise exception 'not stopped' using errcode = 'MDS04';
  end if;
  delete from medication_regimen_versions
   where medication_id = p_medication_id and effective_from > p_now;
  perform record_regimen_version(p_medication_id, p_now);
  update medications
     set stopped_at = null, is_active = true, regimen_effective_from = p_now
   where id = p_medication_id returning * into m;
  perform generate_dose_events(p_medication_id, true, p_now);
  return m;
end;
$$;

create or replace function stop_medicine(p_medication_id uuid)
returns medications
language plpgsql
security definer
set search_path = public
as $$
begin
  perform 1 from medications where id = p_medication_id and owner_id = auth.uid() for update;
  if not found then
    raise exception 'medication not found' using errcode = 'MDO01';
  end if;
  return medicine_stop(p_medication_id, now());
end;
$$;

create or replace function start_medicine(p_medication_id uuid)
returns medications
language plpgsql
security definer
set search_path = public
as $$
begin
  perform 1 from medications where id = p_medication_id and owner_id = auth.uid() for update;
  if not found then
    raise exception 'medication not found' using errcode = 'MDO01';
  end if;
  return medicine_start(p_medication_id, now());
end;
$$;

revoke all on function medicine_stop(uuid, timestamptz)  from public, anon, authenticated;
revoke all on function medicine_start(uuid, timestamptz) from public, anon, authenticated;
revoke all on function stop_medicine(uuid)               from public, anon;
revoke all on function start_medicine(uuid)              from public, anon;

grant execute on function stop_medicine(uuid)  to authenticated;
grant execute on function start_medicine(uuid) to authenticated;
