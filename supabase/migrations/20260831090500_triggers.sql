-- Medify — 0006 Triggers
--
-- Derived data is kept consistent at the database layer rather than in
-- application logic, so that the inventory count and the dose event log it is
-- derived from cannot drift (FR-36).

-- ---------------------------------------------------------------------------
-- updated_at bookkeeping
-- ---------------------------------------------------------------------------

create or replace function set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger profiles_set_updated_at
  before update on profiles
  for each row execute function set_updated_at();

create trigger medications_set_updated_at
  before update on medications
  for each row execute function set_updated_at();

create trigger inventory_set_updated_at
  before update on inventory
  for each row execute function set_updated_at();

-- ---------------------------------------------------------------------------
-- Account provisioning (FR-01)
-- ---------------------------------------------------------------------------

-- A single account serves both the primary-user and the companion role, so
-- registration creates exactly one profile row and no role assignment (FR-04).
create or replace function handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, display_name, contact_number)
  values (
    new.id,
    coalesce(
      nullif(btrim(new.raw_user_meta_data ->> 'display_name'), ''),
      split_part(new.email, '@', 1)
    ),
    nullif(btrim(new.raw_user_meta_data ->> 'contact_number'), '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function handle_new_user();

-- ---------------------------------------------------------------------------
-- Inventory follows the confirmation log (FR-36)
-- ---------------------------------------------------------------------------

create or replace function decrement_inventory_on_confirm()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Fires only on the transition into confirmed, never on a repeated write.
  if new.status = 'confirmed' and (old.status is distinct from 'confirmed') then
    update inventory
       set remaining_units = greatest(0, remaining_units - 1)
     where medication_id = new.medication_id;

    if found then
      insert into inventory_transactions (medication_id, delta, reason, dose_event_id)
      values (new.medication_id, -1, 'dose_confirmed', new.id);
    end if;
  end if;

  return new;
end;
$$;

create trigger dose_events_decrement_inventory
  after update on dose_events
  for each row execute function decrement_inventory_on_confirm();

-- A dose confirmed on insert (an as-needed medication has no pending row to
-- update) must decrement the same way.
create or replace function decrement_inventory_on_insert_confirm()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status = 'confirmed' then
    update inventory
       set remaining_units = greatest(0, remaining_units - 1)
     where medication_id = new.medication_id;

    if found then
      insert into inventory_transactions (medication_id, delta, reason, dose_event_id)
      values (new.medication_id, -1, 'dose_confirmed', new.id);
    end if;
  end if;

  return new;
end;
$$;

create trigger dose_events_decrement_inventory_on_insert
  after insert on dose_events
  for each row execute function decrement_inventory_on_insert_confirm();

-- ---------------------------------------------------------------------------
-- Inventory row exists for every medication
-- ---------------------------------------------------------------------------

create or replace function ensure_inventory_row()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into inventory (medication_id)
  values (new.id)
  on conflict (medication_id) do nothing;
  return new;
end;
$$;

create trigger medications_ensure_inventory
  after insert on medications
  for each row execute function ensure_inventory_row();

-- ---------------------------------------------------------------------------
-- Ownership integrity on dose events
-- ---------------------------------------------------------------------------

-- owner_id is denormalised onto dose_events for row-level security. It is set
-- from the medication rather than trusted from the client, so a caller cannot
-- write a dose event attributed to another account.
create or replace function set_dose_event_owner()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  select m.owner_id into new.owner_id
  from medications m
  where m.id = new.medication_id;

  if new.owner_id is null then
    raise exception 'medication % not found', new.medication_id;
  end if;

  return new;
end;
$$;

create trigger dose_events_set_owner
  before insert on dose_events
  for each row execute function set_dose_event_owner();
