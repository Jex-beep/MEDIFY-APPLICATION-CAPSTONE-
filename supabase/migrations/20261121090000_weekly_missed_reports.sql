-- Medify — iteration 14, migration 1: the weekly missed-dose report, schema (plan D1; FR-39i)
--
-- FR-39i: "compile, each week, a missed-dose report ... delivered to the primary user only".
-- One small row per account and week records that the week was compiled, with the count at
-- that moment and when the person read it. The list of doses is never copied here: it is
-- derived from the dose record when read (record_doses), so it cannot drift from Record.
--
-- Not a notices row on purpose: notices are the companion inbox, and since iteration 13 every
-- notice is queued as a text. This report goes to its owner only and is never texted.

-- ---------------------------------------------------------------------------
-- When the week is compiled (NFR-31: every time-dependent constant in one place)
-- ---------------------------------------------------------------------------

alter table system_timing
  add column missed_report_hour smallint not null default 8
    check (missed_report_hour between 0 and 23);

comment on column system_timing.missed_report_hour is
  'FR-39i. The weekly missed-dose report for the week just ended is compiled from this hour on Monday, in each person''s own time zone.';

-- ---------------------------------------------------------------------------
-- The report record
-- ---------------------------------------------------------------------------

create table weekly_missed_reports (
  id           uuid        primary key default gen_random_uuid(),
  -- Deleted with the account, like every other record of the person (FR-05, NFR-21).
  owner_id     uuid        not null references profiles (id) on delete cascade,
  -- The Monday of the owner-local week (Monday to Sunday) the report covers.
  week_start   date        not null check (extract(isodow from week_start) = 1),
  -- Doses left unconfirmed when the week was compiled. The app shows the live count.
  missed_count integer     not null check (missed_count >= 0),
  compiled_at  timestamptz not null default now(),
  read_at      timestamptz,
  constraint weekly_missed_reports_week_uq unique (owner_id, week_start)
);

comment on table weekly_missed_reports is
  'FR-39i. One row per account and compiled week. Read only through my_missed_report(); written only by compile_missed_report() and mark_missed_report_read().';

-- No client may touch the table: no policy exists, and the privileges are removed as well.
alter table weekly_missed_reports enable row level security;
revoke all on weekly_missed_reports from anon, authenticated;
