-- Medify — 0002 Core tables
--
-- The schema is organised around the account -> medication -> dose event
-- hierarchy. Foreign keys cascade so that account deletion under FR-05 removes
-- the account's own records and terminates any pairings it holds in either
-- direction, rather than leaving orphaned rows that would keep a companion
-- believing they are still receiving alerts.

-- ---------------------------------------------------------------------------
-- Accounts
-- ---------------------------------------------------------------------------

-- One account holds the primary-user and companion roles concurrently (FR-04).
-- There is no role column: the roles are relationships, not account types.
create table profiles (
  id             uuid primary key references auth.users (id) on delete cascade,
  display_name   text        not null check (length(btrim(display_name)) between 1 and 80),
  contact_number text        check (contact_number is null or length(btrim(contact_number)) between 5 and 32),
  -- All scheduling arithmetic resolves local clock times against this zone.
  timezone       text        not null default 'Asia/Manila',
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

comment on table profiles is
  'Account profile. display_name is the name a paired companion sees in an alert (FR-03).';

-- ---------------------------------------------------------------------------
-- Medications and schedules
-- ---------------------------------------------------------------------------

create table medications (
  id                      uuid primary key default gen_random_uuid(),
  owner_id                uuid             not null references profiles (id) on delete cascade,
  name                    text             not null check (length(btrim(name)) between 1 and 120),
  dosage                  text             not null check (length(btrim(dosage)) between 1 and 60),
  form                    text             check (form is null or length(btrim(form)) <= 40),
  regimen_type            regimen_type     not null,
  priority                priority_level   not null default 'medium',
  meal_requirement        meal_requirement not null default 'none',

  -- An as-needed medication is exempt from the duplicate-entry guard so that a
  -- legitimate second dose is not blocked (FR-14, FR-21).
  is_as_needed            boolean          not null default false,

  -- Withholding is the default state. Disclosure is set per medication and is
  -- disabled unless the user turns it on (FR-13, NFR-18).
  disclose_name_in_alerts boolean          not null default false,

  -- Interval regimens only: a fixed number of hours between doses, generated
  -- from the first dose time the user sets (FR-11).
  interval_hours          smallint         check (interval_hours is null or interval_hours between 1 and 24),
  interval_anchor_time    time             ,

  starts_on               date             not null default current_date,
  ends_on                 date             ,

  -- Deactivation preserves the dose history for adherence reporting rather
  -- than deleting it (FR-08).
  is_active               boolean          not null default true,

  created_at              timestamptz      not null default now(),
  updated_at              timestamptz      not null default now(),

  constraint medications_interval_fields_ck check (
    (regimen_type = 'interval'
      and interval_hours is not null
      and interval_anchor_time is not null)
    or
    (regimen_type <> 'interval'
      and interval_hours is null
      and interval_anchor_time is null)
  ),
  constraint medications_date_range_ck check (ends_on is null or ends_on >= starts_on)
);

comment on column medications.disclose_name_in_alerts is
  'FR-13/NFR-18. Disabled by default. Dosage and priority are never disclosed regardless of this flag.';

-- A tapering regimen is recorded as a sequence of steps, each with its own
-- dosage and date range (FR-09).
create table regimen_steps (
  id            uuid primary key default gen_random_uuid(),
  medication_id uuid     not null references medications (id) on delete cascade,
  step_index    smallint not null check (step_index >= 0),
  dosage        text     not null check (length(btrim(dosage)) between 1 and 60),
  starts_on     date     not null,
  ends_on       date     not null,
  constraint regimen_steps_range_ck check (ends_on >= starts_on),
  constraint regimen_steps_unique_index_uq unique (medication_id, step_index)
);

-- Each dose is scheduled either at a fixed clock time or within a designated
-- time window (FR-10). A fixed clock time is the recommended default.
create table schedule_entries (
  id            uuid primary key default gen_random_uuid(),
  medication_id uuid          not null references medications (id) on delete cascade,
  kind          schedule_kind not null,
  clock_time    time          ,
  window_name   time_window   ,
  constraint schedule_entries_kind_ck check (
    (kind = 'clock'  and clock_time is not null and window_name is null)
    or
    (kind = 'window' and window_name is not null and clock_time is null)
  )
);

-- ---------------------------------------------------------------------------
-- Dose events — the system of record
-- ---------------------------------------------------------------------------

-- The record is the confirmation, not the notification. A dose enters history
-- only when the user affirmatively confirms it (FR-17).
create table dose_events (
  id                  uuid          primary key default gen_random_uuid(),
  medication_id       uuid          not null references medications (id) on delete cascade,
  -- Denormalised from medications so that row-level security resolves without
  -- a join on every read.
  owner_id            uuid          not null references profiles (id) on delete cascade,

  -- The moment the dose falls due. For a windowed dose this is the opening of
  -- the window; the grace period runs from window_ends_at instead.
  scheduled_for       timestamptz   not null,
  window_ends_at      timestamptz   ,
  schedule_kind       schedule_kind not null,
  -- Retained so the dose can be described to the user the way it was
  -- prescribed ("morning") rather than as a pair of clock times.
  window_name         time_window   ,

  status              dose_status   not null default 'pending',
  confirmed_at        timestamptz   ,
  skipped_at          timestamptz   ,
  source              dose_source   ,

  -- When the user actually tapped confirm. May precede the server write, since
  -- confirmations recorded offline are queued and synchronised later (NFR-12).
  client_recorded_at  timestamptz   ,

  created_at          timestamptz   not null default now(),

  -- Regeneration is idempotent: one dose per medication per scheduled moment.
  constraint dose_events_unique_slot_uq unique (medication_id, scheduled_for),

  constraint dose_events_window_ck check (
    (schedule_kind = 'window' and window_ends_at is not null and window_name is not null)
    or
    (schedule_kind = 'clock'  and window_ends_at is null     and window_name is null)
  ),
  constraint dose_events_status_ck check (
    (status = 'confirmed' and confirmed_at is not null and skipped_at is null)
    or
    (status = 'skipped'   and skipped_at   is not null and confirmed_at is null)
    or
    (status in ('pending', 'missed') and confirmed_at is null and skipped_at is null)
  )
);

comment on table dose_events is
  'Authoritative dose history. Confirmed status is written only by an explicit user confirmation (FR-17), never by a notification being dismissed.';

-- ---------------------------------------------------------------------------
-- Inventory
-- ---------------------------------------------------------------------------

-- Deriving the count from the confirmation log keeps the inventory consistent
-- with the intake record and adds no further task for the user (FR-36).
create table inventory (
  medication_id         uuid          primary key references medications (id) on delete cascade,
  remaining_units       numeric(10,2) not null default 0 check (remaining_units >= 0),
  -- The threshold is expressed in days of remaining supply, defaulting to
  -- three; the dose count is derived from the regimen (FR-35).
  refill_threshold_days smallint      not null default 3 check (refill_threshold_days between 1 and 30),
  last_refill_at        timestamptz   ,
  low_stock_notified_at timestamptz   ,
  updated_at            timestamptz   not null default now()
);

create table inventory_transactions (
  id            uuid             primary key default gen_random_uuid(),
  medication_id uuid             not null references medications (id) on delete cascade,
  delta         numeric(10,2)    not null,
  reason        inventory_reason not null,
  dose_event_id uuid             references dose_events (id) on delete set null,
  created_at    timestamptz      not null default now()
);

-- ---------------------------------------------------------------------------
-- Companion pairing
-- ---------------------------------------------------------------------------

-- Pairing is directional and independent. It is initiated by the primary user
-- (FR-22), requires the invited account's acceptance (FR-23), and may be paused
-- or revoked by the primary user at any time without the companion's
-- agreement (FR-24).
create table pairings (
  id              uuid           primary key default gen_random_uuid(),
  primary_user_id uuid           not null references profiles (id) on delete cascade,
  companion_id    uuid           references profiles (id) on delete cascade,
  invited_email   text           not null,
  status          pairing_status not null default 'invited',
  invited_at      timestamptz    not null default now(),
  responded_at    timestamptz    ,
  paused_at       timestamptz    ,
  revoked_at      timestamptz    ,
  constraint pairings_not_self_ck check (companion_id is null or companion_id <> primary_user_id)
);

-- One live pairing per (primary user, companion) ordered pair. Two users may
-- nominate each other, which is two rows, not one.
create unique index pairings_active_pair_uq
  on pairings (primary_user_id, companion_id)
  where companion_id is not null and status in ('invited', 'active', 'paused');

-- ---------------------------------------------------------------------------
-- Devices, alerts, dispatch record
-- ---------------------------------------------------------------------------

create table devices (
  id             uuid        primary key default gen_random_uuid(),
  account_id     uuid        not null references profiles (id) on delete cascade,
  fcm_token      text        not null unique,
  platform       text        not null check (platform in ('android', 'web')),
  -- Drives the unverified marking on a companion alert (NFR-15).
  last_synced_at timestamptz not null default now(),
  created_at     timestamptz not null default now()
);

-- The system retains a record of each alert issued, its delivery status and
-- whether it was escalated. That record supports the adherence summary
-- delivered to the primary user and the system's own diagnostics. It is never
-- presented to the companion.
create table alerts (
  id                        uuid                  primary key default gen_random_uuid(),
  dose_event_id             uuid                  not null references dose_events (id) on delete cascade,
  pairing_id                uuid                  not null references pairings (id) on delete cascade,
  primary_user_id           uuid                  not null references profiles (id) on delete cascade,
  -- Alerting is limited to two stages (FR-32, FR-33).
  stage                     smallint              not null check (stage in (1, 2)),
  dispatched_at             timestamptz           not null default now(),
  delivery_status           alert_delivery_status not null default 'queued',
  -- The alert states that the dose could not be verified rather than that it
  -- was missed, where the primary user's device has not synchronised (NFR-15).
  was_unverified            boolean               not null default false,
  disclosed_medication_name boolean               not null default false,
  -- Idempotency: the minute-cron can never issue the same stage twice.
  constraint alerts_stage_uq unique (dose_event_id, stage)
);

-- Scheduled time, server dispatch time and device receipt time, compared
-- across the trial period for the performance testing of NFR-06 and NFR-09.
create table notification_dispatches (
  id             uuid              primary key default gen_random_uuid(),
  kind           notification_kind not null,
  account_id     uuid              not null references profiles (id) on delete cascade,
  dose_event_id  uuid              references dose_events (id) on delete cascade,
  reference_time timestamptz       not null,
  dispatched_at  timestamptz       not null default now(),
  received_at    timestamptz       ,
  delivery_status alert_delivery_status not null default 'queued'
);

comment on table notification_dispatches is
  'Timing evidence for NFR-06 (prompt within 60s) and NFR-09 (companion alert within 60s).';
