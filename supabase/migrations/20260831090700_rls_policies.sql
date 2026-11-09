-- Medify — 0008 Row-level security
--
-- Access control is enforced by the database rather than by application logic
-- (NFR-17), so the system holds no privileged application account capable of
-- reading another user's medication data, and the restriction cannot be
-- bypassed by writing a different client.
--
-- The companion role appears nowhere below as a grant of read access. Holding a
-- companion role over another account confers no ability to view that account's
-- medication list, dose history, inventory or reports. The alert itself, which
-- is dispatched by the server rather than read from the database by the
-- companion, is the entire extent of the access granted (FR-25).
--
-- The scheduled server component connects with the service role, which bypasses
-- row-level security by design; it is the only component that must evaluate
-- every account's doses. That key never leaves the server container.

-- ---------------------------------------------------------------------------
alter table profiles                enable row level security;
alter table medications             enable row level security;
alter table regimen_steps           enable row level security;
alter table schedule_entries        enable row level security;
alter table dose_events             enable row level security;
alter table inventory               enable row level security;
alter table inventory_transactions  enable row level security;
alter table pairings                enable row level security;
alter table devices                 enable row level security;
alter table alerts                  enable row level security;
alter table notification_dispatches enable row level security;
alter table system_timing           enable row level security;

-- Nothing in this schema is reachable without authentication (FR-02).
revoke all on profiles, medications, regimen_steps, schedule_entries,
              dose_events, inventory, inventory_transactions, pairings,
              devices, alerts, notification_dispatches, system_timing
  from anon;

-- ---------------------------------------------------------------------------
-- profiles
-- ---------------------------------------------------------------------------

create policy profiles_select_own on profiles
  for select to authenticated
  using (id = auth.uid());

create policy profiles_update_own on profiles
  for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

create policy profiles_delete_own on profiles
  for delete to authenticated
  using (id = auth.uid());

-- ---------------------------------------------------------------------------
-- medications and their schedule detail
-- ---------------------------------------------------------------------------

create policy medications_all_own on medications
  for all to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

create policy regimen_steps_all_own on regimen_steps
  for all to authenticated
  using (
    exists (select 1 from medications m
            where m.id = regimen_steps.medication_id and m.owner_id = auth.uid())
  )
  with check (
    exists (select 1 from medications m
            where m.id = regimen_steps.medication_id and m.owner_id = auth.uid())
  );

create policy schedule_entries_all_own on schedule_entries
  for all to authenticated
  using (
    exists (select 1 from medications m
            where m.id = schedule_entries.medication_id and m.owner_id = auth.uid())
  )
  with check (
    exists (select 1 from medications m
            where m.id = schedule_entries.medication_id and m.owner_id = auth.uid())
  );

-- ---------------------------------------------------------------------------
-- dose events
-- ---------------------------------------------------------------------------

create policy dose_events_select_own on dose_events
  for select to authenticated
  using (owner_id = auth.uid());

-- Inserts are permitted so that an as-needed dose can be recorded on demand.
-- owner_id is overwritten from the medication by a trigger, so the value the
-- client sends cannot attribute a dose to another account.
create policy dose_events_insert_own on dose_events
  for insert to authenticated
  with check (
    exists (select 1 from medications m
            where m.id = dose_events.medication_id and m.owner_id = auth.uid())
  );

create policy dose_events_update_own on dose_events
  for update to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

-- Dose history is not client-deletable. Deactivating a medication preserves its
-- history for adherence reporting (FR-08); erasing the account removes it by
-- cascade (FR-05). There is no third path.

-- ---------------------------------------------------------------------------
-- inventory
-- ---------------------------------------------------------------------------

create policy inventory_all_own on inventory
  for all to authenticated
  using (
    exists (select 1 from medications m
            where m.id = inventory.medication_id and m.owner_id = auth.uid())
  )
  with check (
    exists (select 1 from medications m
            where m.id = inventory.medication_id and m.owner_id = auth.uid())
  );

create policy inventory_tx_select_own on inventory_transactions
  for select to authenticated
  using (
    exists (select 1 from medications m
            where m.id = inventory_transactions.medication_id and m.owner_id = auth.uid())
  );

create policy inventory_tx_insert_own on inventory_transactions
  for insert to authenticated
  with check (
    exists (select 1 from medications m
            where m.id = inventory_transactions.medication_id and m.owner_id = auth.uid())
  );

-- ---------------------------------------------------------------------------
-- pairings
-- ---------------------------------------------------------------------------

-- Visible to the primary user, to the accepted companion, and to the account
-- whose email address holds an outstanding invitation.
create policy pairings_select_participant on pairings
  for select to authenticated
  using (
    primary_user_id = auth.uid()
    or companion_id = auth.uid()
    or (status = 'invited'
        and lower(invited_email) = lower(coalesce(auth.jwt() ->> 'email', '')))
  );

-- Pairing is initiated by the primary user only. A companion cannot attach
-- themselves to an account (FR-22).
create policy pairings_insert_as_primary on pairings
  for insert to authenticated
  with check (primary_user_id = auth.uid());

-- The primary user may pause or revoke at any time without the companion's
-- agreement (FR-24).
create policy pairings_update_as_primary on pairings
  for update to authenticated
  using (primary_user_id = auth.uid())
  with check (primary_user_id = auth.uid());

-- The invited account accepts or declines. It may claim only an invitation
-- addressed to its own email address, and only by naming itself as the
-- companion (FR-23).
create policy pairings_update_as_invitee on pairings
  for update to authenticated
  using (
    status = 'invited'
    and lower(invited_email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  )
  with check (
    companion_id = auth.uid()
    and status in ('active', 'declined')
  );

create policy pairings_delete_as_primary on pairings
  for delete to authenticated
  using (primary_user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- devices
-- ---------------------------------------------------------------------------

create policy devices_all_own on devices
  for all to authenticated
  using (account_id = auth.uid())
  with check (account_id = auth.uid());

-- ---------------------------------------------------------------------------
-- alerts and dispatch record
-- ---------------------------------------------------------------------------

-- The alert record supports the adherence summary delivered to the primary
-- user and the system's own diagnostics. It is not presented to the companion,
-- who receives the notification itself and nothing further.
create policy alerts_select_primary_user on alerts
  for select to authenticated
  using (primary_user_id = auth.uid());

create policy dispatches_select_own on notification_dispatches
  for select to authenticated
  using (account_id = auth.uid());

-- A client may stamp receipt of its own notification, which is what the
-- performance measurement of NFR-06 and NFR-09 compares against dispatch.
create policy dispatches_update_own on notification_dispatches
  for update to authenticated
  using (account_id = auth.uid())
  with check (account_id = auth.uid());

-- ---------------------------------------------------------------------------
-- system timing
-- ---------------------------------------------------------------------------

-- Readable so that the medication form can show the user what "morning" means
-- in clock terms. Not writable by any client; changing a value is a migration.
create policy system_timing_select on system_timing
  for select to authenticated
  using (true);
