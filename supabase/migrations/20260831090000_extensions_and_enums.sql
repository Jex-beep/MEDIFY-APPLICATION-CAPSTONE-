-- Medify — 0001 Extensions and enumerated types
--
-- Every schema change in this project is a numbered migration applied with the
-- Supabase CLI. The schema is never edited by hand in a management console, so
-- that it is reproducible from the repository alone.

create extension if not exists "pgcrypto";

-- Regimen types the system supports (FR-09, FR-11).
create type regimen_type as enum (
  'daily',
  'alternate_day',
  'tapering',
  'interval'
);

-- A dose is scheduled either at a fixed clock time or within a designated
-- period of the day (FR-10). Interval regimens are clock-only, since a fixed
-- number of hours between doses is incompatible with a period of the day.
create type schedule_kind as enum (
  'clock',
  'window'
);

-- Window boundaries themselves live in the server timing module, not here, so
-- that the one provisional value in the requirements can be changed in a single
-- place (NFR-31).
create type time_window as enum (
  'morning',
  'afternoon',
  'evening'
);

-- Priority determines the length of a medication's grace period and carries no
-- clinical meaning within the system (FR-12).
create type priority_level as enum (
  'low',
  'medium',
  'high'
);

-- Recorded as the user's prescription states it; the system never infers this
-- and holds no data source from which it could be inferred (FR-16).
create type meal_requirement as enum (
  'before_meal',
  'after_meal',
  'none'
);

-- A deliberate skip is a distinct status from an unconfirmed dose (FR-18).
create type dose_status as enum (
  'pending',
  'confirmed',
  'skipped',
  'missed'
);

create type dose_source as enum (
  'web',
  'mobile',
  'voice'
);

create type pairing_status as enum (
  'invited',
  'active',
  'paused',
  'revoked',
  'declined'
);

create type alert_delivery_status as enum (
  'queued',
  'sent',
  'failed'
);

create type notification_kind as enum (
  'due_dose',
  'companion_alert',
  'low_stock',
  'pairing'
);

create type inventory_reason as enum (
  'dose_confirmed',
  'dose_unconfirmed',
  'refill',
  'adjustment'
);
