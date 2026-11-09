-- Medify — 0003 Indexes

-- Ownership lookups, hit by every row-level security policy.
create index medications_owner_idx        on medications (owner_id) where is_active;
create index dose_events_owner_idx        on dose_events (owner_id);

-- The day's dose list, which is the default landing screen and therefore the
-- most frequently executed query in the system (FR-15, NFR-03).
create index dose_events_owner_schedule_idx
  on dose_events (owner_id, scheduled_for);

-- The scheduled server process scans for doses now due and for unconfirmed
-- doses past their grace period, once a minute, across all accounts.
create index dose_events_pending_idx
  on dose_events (scheduled_for)
  where status = 'pending';

-- Backs the duplicate-entry guard, which asks when this medication was last
-- confirmed (FR-19, FR-20, FR-21).
create index dose_events_guard_idx
  on dose_events (medication_id, confirmed_at desc)
  where status = 'confirmed';

create index regimen_steps_medication_idx    on regimen_steps (medication_id);
create index schedule_entries_medication_idx on schedule_entries (medication_id);
create index inventory_tx_medication_idx     on inventory_transactions (medication_id, created_at desc);

-- Both directions of a pairing are queried: a user's own companions, and the
-- accounts for which this user is the companion.
create index pairings_primary_idx   on pairings (primary_user_id) where status = 'active';
create index pairings_companion_idx on pairings (companion_id)    where status = 'active';
create index pairings_invited_email_idx on pairings (lower(invited_email)) where status = 'invited';

create index devices_account_idx on devices (account_id);
create index alerts_primary_user_idx on alerts (primary_user_id, dispatched_at desc);
create index notification_dispatches_account_idx
  on notification_dispatches (account_id, dispatched_at desc);
