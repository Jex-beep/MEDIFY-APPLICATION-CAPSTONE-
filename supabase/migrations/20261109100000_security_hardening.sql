-- Medify — iteration 3, migration 1: security hardening (plan D2)
--
-- Fixes C8 (clients could write dose_events and delete medications), C9
-- (delete_my_account was immediate), C12 policy holes (pairings) and the
-- coordinator's HIGH/MEDIUM findings from the audit of every UPDATE / INSERT /
-- DELETE policy.
--
-- Principle: clients READ through row-level security and WRITE only through
-- SECURITY DEFINER functions. Each such function sets search_path, checks
-- auth.uid(), is revoked from public and anon, and is granted to authenticated.
--
-- Custom SQLSTATEs added here:
--   MDP01  pairing not found, not addressed to the caller, or bad transition

-- ---------------------------------------------------------------------------
-- pairings (HIGH)
-- ---------------------------------------------------------------------------

-- Direct updates let an invitee rewrite primary_user_id / invited_email, and a
-- delete cascade-removed alerts without the FR-06 notice.
drop policy if exists pairings_update_as_invitee on pairings;
drop policy if exists pairings_update_as_primary on pairings;
drop policy if exists pairings_delete_as_primary on pairings;
drop policy if exists pairings_insert_as_primary on pairings;

-- An invitation starts life as an invitation: nobody can insert an accepted
-- pairing, or name a companion who never agreed (FR-22, FR-23).
create policy pairings_insert_as_primary on pairings
  for insert to authenticated
  with check (
    primary_user_id = auth.uid()
    and status = 'invited'
    and companion_id is null
    and responded_at is null
    and paused_at is null
    and revoked_at is null
  );

-- Belt and braces, for every role: who invited whom never changes.
create or replace function pairings_pin_columns()
returns trigger
language plpgsql
as $$
begin
  if new.id is distinct from old.id
     or new.primary_user_id is distinct from old.primary_user_id
     or new.invited_email is distinct from old.invited_email
     or new.invited_at is distinct from old.invited_at then
    raise exception 'pairing identity columns cannot change'
      using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;

create trigger pairings_pin_columns
  before update on pairings
  for each row execute function pairings_pin_columns();

-- The invited account answers an invitation addressed to its own email.
create or replace function respond_to_pairing(p_id uuid, p_status pairing_status)
returns pairings
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row pairings;
begin
  update pairings
     set companion_id = auth.uid(),
         status       = p_status,
         responded_at = now()
   where id = p_id
     and status = 'invited'
     and auth.uid() is not null
     and primary_user_id <> auth.uid()
     and lower(invited_email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  returning * into v_row;

  if not found then
    raise exception 'pairing not found' using errcode = 'MDP01';
  end if;
  return v_row;
end;
$$;

create or replace function accept_pairing(p_id uuid)
returns pairings
language sql
security definer
set search_path = public
as $$ select respond_to_pairing(p_id, 'active'); $$;

create or replace function decline_pairing(p_id uuid)
returns pairings
language sql
security definer
set search_path = public
as $$ select respond_to_pairing(p_id, 'declined'); $$;

-- The primary user pauses, resumes or revokes at any time (FR-24).
create or replace function set_pairing_status(p_id uuid, p_status pairing_status)
returns pairings
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row pairings;
begin
  select * into v_row from pairings
   where id = p_id and primary_user_id = auth.uid()
   for update;

  if not found or not (
       (v_row.status = 'active' and p_status = 'paused')
    or (v_row.status = 'paused' and p_status = 'active')
    or (v_row.status in ('invited', 'active', 'paused') and p_status = 'revoked')
  ) then
    raise exception 'pairing not found or change not allowed' using errcode = 'MDP01';
  end if;

  update pairings
     set status     = p_status,
         paused_at  = case when p_status = 'paused' then now()
                          when p_status = 'active' then null
                          else paused_at end,
         revoked_at = case when p_status = 'revoked' then now() else revoked_at end
   where id = p_id
  returning * into v_row;
  return v_row;
end;
$$;

-- ---------------------------------------------------------------------------
-- dose_events (MEDIUM, C8)
-- ---------------------------------------------------------------------------

-- The insert policy let a client insert status = 'confirmed' and bypass the
-- duplicate-entry guard; the update policy let it rewrite any column.
drop policy if exists dose_events_update_own on dose_events;
drop policy if exists dose_events_insert_own on dose_events;

-- A dose's identity is fixed once generated, for every role.
create or replace function dose_events_pin_columns()
returns trigger
language plpgsql
as $$
begin
  if new.id is distinct from old.id
     or new.medication_id is distinct from old.medication_id
     or new.owner_id is distinct from old.owner_id
     or new.scheduled_for is distinct from old.scheduled_for
     or new.window_ends_at is distinct from old.window_ends_at
     or new.schedule_kind is distinct from old.schedule_kind
     or new.window_name is distinct from old.window_name then
    raise exception 'dose identity columns cannot change'
      using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;

create trigger dose_events_pin_columns
  before update on dose_events
  for each row execute function dose_events_pin_columns();

-- ---------------------------------------------------------------------------
-- medications, regimen_steps, schedule_entries, inventory (read only)
-- ---------------------------------------------------------------------------

-- Removing DELETE protects dose history, which cascades from medications (FR-08).
drop policy if exists medications_all_own on medications;
create policy medications_select_own on medications
  for select to authenticated
  using (owner_id = auth.uid());

drop policy if exists regimen_steps_all_own on regimen_steps;
create policy regimen_steps_select_own on regimen_steps
  for select to authenticated
  using (exists (select 1 from medications m
                 where m.id = regimen_steps.medication_id and m.owner_id = auth.uid()));

drop policy if exists schedule_entries_all_own on schedule_entries;
create policy schedule_entries_select_own on schedule_entries
  for select to authenticated
  using (exists (select 1 from medications m
                 where m.id = schedule_entries.medication_id and m.owner_id = auth.uid()));

-- Refill goes through record_refill(); the count follows the confirmation log.
drop policy if exists inventory_all_own on inventory;
create policy inventory_select_own on inventory
  for select to authenticated
  using (exists (select 1 from medications m
                 where m.id = inventory.medication_id and m.owner_id = auth.uid()));

-- Clients must not fabricate supply history.
drop policy if exists inventory_tx_insert_own on inventory_transactions;

-- ---------------------------------------------------------------------------
-- notification_dispatches
-- ---------------------------------------------------------------------------

-- The update policy let a client rewrite the dispatch evidence for NFR-06/09.
drop policy if exists dispatches_update_own on notification_dispatches;

create or replace function mark_dispatch_received(p_id uuid)
returns void
language sql
security definer
set search_path = public
as $$
  update notification_dispatches
     set received_at = coalesce(received_at, now())
   where id = p_id and account_id = auth.uid();
$$;

-- ---------------------------------------------------------------------------
-- profiles
-- ---------------------------------------------------------------------------

-- Deleting an account goes through the account flow (FR-05), never a row delete.
drop policy if exists profiles_delete_own on profiles;

-- A signed-in user may edit their name and timezone, nothing else. contact_number
-- is synced from the phone number the auth service verified.
create or replace function profiles_guard_update()
returns trigger
language plpgsql
as $$
begin
  if current_user = 'authenticated' then
    if new.id is distinct from old.id
       or new.created_at is distinct from old.created_at
       or new.contact_number is distinct from old.contact_number then
      raise exception 'this profile field cannot be changed'
        using errcode = 'insufficient_privilege';
    end if;
  end if;

  if new.timezone is distinct from old.timezone
     and not exists (select 1 from pg_timezone_names where name = new.timezone) then
    raise exception 'unknown timezone' using errcode = 'MDV01';
  end if;

  if length(btrim(new.display_name)) not between 1 and 80 then
    raise exception 'display name must be 1 to 80 characters' using errcode = 'MDV01';
  end if;
  return new;
end;
$$;

create trigger profiles_guard_update
  before update on profiles
  for each row execute function profiles_guard_update();

-- ---------------------------------------------------------------------------
-- Functions no client may call any more
-- ---------------------------------------------------------------------------

-- save_medication: generates already-overdue doses and same-day duplicates (C4).
-- regenerate_dose_events: churns dose ids and deletes prompts by cascade.
-- delete_my_account: immediate and irreversible (C9, FR-05 / FR-05d).
revoke execute on function save_medication(jsonb)            from authenticated;
revoke execute on function regenerate_dose_events(uuid, int) from authenticated;
revoke execute on function delete_my_account()               from authenticated;

-- ---------------------------------------------------------------------------
-- Grants for the new functions
-- ---------------------------------------------------------------------------

revoke all on function respond_to_pairing(uuid, pairing_status) from public, anon, authenticated;
revoke all on function accept_pairing(uuid)                     from public, anon;
revoke all on function decline_pairing(uuid)                    from public, anon;
revoke all on function set_pairing_status(uuid, pairing_status) from public, anon;
revoke all on function mark_dispatch_received(uuid)             from public, anon;

grant execute on function accept_pairing(uuid)                     to authenticated;
grant execute on function decline_pairing(uuid)                    to authenticated;
grant execute on function set_pairing_status(uuid, pairing_status) to authenticated;
grant execute on function mark_dispatch_received(uuid)             to authenticated;
