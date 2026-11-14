-- Medify — iteration 9, migration 1: recording an as-needed dose (plan D1-D4)
--
-- FR-14, FR-21, FR-21a, FR-36. An intake of an as-needed medicine is stored in its own table,
-- never in dose_events (C64): it has no due time, so it can never guard another dose, be
-- marked missed, alert a companion or count toward adherence. FR-21 holds by construction.
--
-- Custom SQLSTATEs: MDO01 not found or not the caller's; MDO02 the medicine is stopped;
-- MDV01 invalid value; MDR01 not an as-needed medicine right now; MDR02 recorded recently,
-- ask again (detail = the last time, UTC); MDU01 Undo is no longer available.
--
-- Lock order: medication -> intake -> inventory, matching the dose RPCs.

-- ---------------------------------------------------------------------------
-- D1. Storage
-- ---------------------------------------------------------------------------

alter table system_timing
  add column as_needed_recent_minutes smallint not null default 60
    check (as_needed_recent_minutes between 0 and 720);   -- 0 turns the question off (NFR-31)

create table as_needed_intakes (
  id                 uuid primary key,                      -- the client's request id (D2)
  medication_id      uuid not null references medications (id) on delete cascade,
  owner_id           uuid not null references profiles (id) on delete cascade,
  taken_at           timestamptz not null default now(),    -- server time, never the client's
  dosage             text not null check (length(btrim(dosage)) between 1 and 60),  -- snapshot
  source             dose_source not null default 'web',
  client_recorded_at timestamptz,
  withdrawn_at       timestamptz,
  created_at         timestamptz not null default now(),
  constraint as_needed_intakes_withdrawn_ck check (withdrawn_at is null or withdrawn_at >= taken_at)
);

create index as_needed_intakes_owner_idx on as_needed_intakes (owner_id, taken_at desc);
create index as_needed_intakes_med_idx   on as_needed_intakes (medication_id, taken_at desc)
  where withdrawn_at is null;

alter table inventory_transactions
  add column as_needed_intake_id uuid references as_needed_intakes (id) on delete set null;

-- Row level security: the owner reads her own rows; nobody writes directly. Every write goes
-- through the RPCs below. Companions read only through record_history.
alter table as_needed_intakes enable row level security;

revoke all on as_needed_intakes from anon;
revoke insert, update, delete, truncate on as_needed_intakes from authenticated;

create policy as_needed_intakes_select_own on as_needed_intakes
  for select to authenticated
  using (owner_id = auth.uid());

-- An intake is a record: the only change ever allowed, for every role, is withdrawing it once.
create function as_needed_intakes_pin()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if old.withdrawn_at is not null or new.withdrawn_at is null
     or (to_jsonb(new) - 'withdrawn_at') <> (to_jsonb(old) - 'withdrawn_at') then
    raise exception 'an intake can only be withdrawn, once' using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke all on function as_needed_intakes_pin() from public, anon, authenticated;

create trigger as_needed_intakes_pin
  before update on as_needed_intakes
  for each row execute function as_needed_intakes_pin();

-- An active companion's open view is told to refresh (signal only; no alert, no notice).
create trigger as_needed_intakes_bump_signals
  after insert or update on as_needed_intakes
  for each row execute function bump_signals_for_row();

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables
                      where pubname = 'supabase_realtime' and schemaname = 'public'
                        and tablename = 'as_needed_intakes') then
    alter publication supabase_realtime add table public.as_needed_intakes;
  end if;
end
$$;

-- ---------------------------------------------------------------------------
-- D2. Record an intake
-- ---------------------------------------------------------------------------

-- p_request_id is the intake's id, chosen by the client: sending the same id again returns the
-- stored intake and changes nothing, so a retry after a lost answer can never record twice.
create function record_as_needed_dose(
  p_medication_id      uuid,
  p_request_id         uuid,
  p_acknowledge_recent boolean     default false,
  p_source             dose_source default 'web',
  p_client_recorded_at timestamptz default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid    uuid := auth.uid();
  m        medications;
  i        as_needed_intakes;
  v_recent smallint;
  v_cap    smallint;
  v_last   timestamptz;
  v_before numeric;
  v_after  numeric;
begin
  if v_uid is null then
    raise exception 'medicine not found' using errcode = 'MDO01';
  end if;
  if p_request_id is null then
    raise exception 'a request id is required' using errcode = 'MDV01';
  end if;

  -- The medicine lock serialises every write for this medicine.
  select * into m from medications
   where id = p_medication_id and owner_id = v_uid
   for update;
  if not found then
    raise exception 'medicine not found' using errcode = 'MDO01';
  end if;

  select t.as_needed_recent_minutes, t.guard_cap_minutes into v_recent, v_cap
    from system_timing t where t.id;

  -- Replay. SECURITY DEFINER bypasses RLS: the owner and medicine checks are the only guard.
  -- Any other holder of the id answers "not found", so another account's id is never revealed;
  -- a withdrawn intake's id is spent.
  select * into i from as_needed_intakes where id = p_request_id;
  if found then
    if i.owner_id <> v_uid or i.medication_id <> m.id or i.withdrawn_at is not null then
      raise exception 'medicine not found' using errcode = 'MDO01';
    end if;
    return jsonb_build_object('id', i.id, 'medication_id', i.medication_id, 'taken_at', i.taken_at,
      'undo_until', i.taken_at + make_interval(mins => v_cap), 'replayed', true);
  end if;

  if m.stopped_at is not null then
    raise exception 'medicine is stopped' using errcode = 'MDO02';
  end if;
  -- A switch to as-needed that starts tomorrow is not recordable today; a switch to set
  -- times stops recording at once.
  if not m.is_as_needed or m.regimen_effective_from > now() then
    raise exception 'not an as-needed medicine right now' using errcode = 'MDR01';
  end if;

  -- A second intake is legitimate, but a second tap on a stale screen is not: inside the
  -- window the caller is told the last time and must ask again. Never blocked.
  select max(a.taken_at) into v_last
    from as_needed_intakes a
   where a.medication_id = m.id and a.withdrawn_at is null;
  if v_recent > 0 and v_last > now() - make_interval(mins => v_recent)
     and not coalesce(p_acknowledge_recent, false) then
    raise exception 'recorded recently' using errcode = 'MDR02', detail = iso_utc(v_last);
  end if;

  begin
    insert into as_needed_intakes (id, medication_id, owner_id, taken_at, dosage, source, client_recorded_at)
    values (p_request_id, m.id, v_uid, now(), m.dosage, coalesce(p_source, 'web'),
            coalesce(p_client_recorded_at, now()))
    returning * into i;
  exception when unique_violation then
    -- The id was taken between the replay check and here (another medicine or account).
    raise exception 'medicine not found' using errcode = 'MDO01';
  end;

  -- Supply (FR-36): the same rule as a confirmed dose. An untracked or empty count never
  -- blocks a record, and only a real change is logged.
  select remaining_units into v_before from inventory where medication_id = m.id for update;
  if found then
    v_after := greatest(0, v_before - 1);
    if v_after <> v_before then
      update inventory set remaining_units = v_after where medication_id = m.id;
      insert into inventory_transactions (medication_id, delta, reason, as_needed_intake_id)
      values (m.id, v_after - v_before, 'dose_confirmed', i.id);
    end if;
  end if;

  return jsonb_build_object('id', i.id, 'medication_id', i.medication_id, 'taken_at', i.taken_at,
    'undo_until', i.taken_at + make_interval(mins => v_cap), 'replayed', false);
end;
$$;

-- ---------------------------------------------------------------------------
-- D3. Undo (FR-21a): for guard_cap_minutes, the guard interval of a dose with no next dose
-- ---------------------------------------------------------------------------

-- The row is kept and marked withdrawn. A stopped medicine does not block an Undo:
-- correcting the record is always safe.
create function withdraw_as_needed_dose(p_intake_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  i       as_needed_intakes;
  v_cap   smallint;
  v_taken numeric;
begin
  select * into i from as_needed_intakes where id = p_intake_id and owner_id = auth.uid();
  if not found then
    raise exception 'intake not found' using errcode = 'MDO01';
  end if;
  perform 1 from medications where id = i.medication_id for update;
  select * into i from as_needed_intakes where id = p_intake_id for update;
  select t.guard_cap_minutes into v_cap from system_timing t where t.id;

  if i.withdrawn_at is not null or now() >= i.taken_at + make_interval(mins => v_cap) then
    raise exception 'undo expired' using errcode = 'MDU01';
  end if;

  update as_needed_intakes set withdrawn_at = now() where id = i.id returning * into i;

  -- Give back exactly what this intake took (nothing, when the count was untracked or 0).
  perform 1 from inventory where medication_id = i.medication_id for update;
  if found then
    select -coalesce(sum(t.delta), 0) into v_taken
      from inventory_transactions t
     where t.as_needed_intake_id = i.id and t.reason in ('dose_confirmed', 'dose_unconfirmed');
    if v_taken > 0 then
      update inventory set remaining_units = remaining_units + v_taken
       where medication_id = i.medication_id;
      insert into inventory_transactions (medication_id, delta, reason, as_needed_intake_id)
      values (i.medication_id, v_taken, 'dose_unconfirmed', i.id);
    end if;
  end if;

  return jsonb_build_object('id', i.id, 'withdrawn_at', i.withdrawn_at);
end;
$$;

-- ---------------------------------------------------------------------------
-- D4. Today's as-needed medicines and intakes
-- ---------------------------------------------------------------------------

-- SECURITY INVOKER: row level security applies; the owner filters are belt and braces.
create function as_needed_today(p_from timestamptz, p_to timestamptz)
returns jsonb
language plpgsql
stable
security invoker
set search_path = public, pg_temp
as $$
declare
  v_uid    uuid := auth.uid();
  v_recent smallint;
  v_cap    smallint;
begin
  if p_from is null or p_to is null or p_to <= p_from or p_to - p_from > interval '48 hours' then
    raise exception 'range must be within 48 hours' using errcode = 'MDV01';
  end if;
  select t.as_needed_recent_minutes, t.guard_cap_minutes into v_recent, v_cap
    from system_timing t where t.id;

  return jsonb_build_object(
    'recent_minutes', v_recent,
    'medicines', coalesce((
      select jsonb_agg(jsonb_build_object(
               'medication_id', m.id, 'name', m.name, 'dosage', m.dosage, 'form', m.form,
               'meal_requirement', m.meal_requirement,
               'last_taken_at', (
                 select max(a.taken_at) from as_needed_intakes a
                  where a.medication_id = m.id and a.owner_id = v_uid and a.withdrawn_at is null),
               'intakes', coalesce((
                 select jsonb_agg(jsonb_build_object(
                          'id', a.id, 'taken_at', a.taken_at,
                          'undo_until', a.taken_at + make_interval(mins => v_cap))
                        order by a.taken_at desc, a.id)
                   from as_needed_intakes a
                  where a.medication_id = m.id and a.owner_id = v_uid and a.withdrawn_at is null
                    and a.taken_at >= p_from and a.taken_at < p_to), '[]'::jsonb))
             order by lower(m.name), m.id)
        from medications m
       where m.owner_id = v_uid
         and m.is_as_needed
         and m.stopped_at is null
         and m.regimen_effective_from <= now()), '[]'::jsonb));
end;
$$;

revoke all on function record_as_needed_dose(uuid, uuid, boolean, dose_source, timestamptz) from public, anon;
revoke all on function withdraw_as_needed_dose(uuid)                                        from public, anon;
revoke all on function as_needed_today(timestamptz, timestamptz)                            from public, anon;

grant execute on function record_as_needed_dose(uuid, uuid, boolean, dose_source, timestamptz) to authenticated;
grant execute on function withdraw_as_needed_dose(uuid)                                        to authenticated;
grant execute on function as_needed_today(timestamptz, timestamptz)                            to authenticated;
