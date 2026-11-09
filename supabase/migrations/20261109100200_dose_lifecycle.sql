-- Medify — iteration 3, migration 3: dose lifecycle columns (plan D4)
--
-- Fixes C5 (grace came from the medicine's CURRENT priority, so a priority
-- edit changed today's alerts retroactively) by snapshotting priority on each
-- dose. Adds what the dose RPCs (migration 6) need: when a dose opens (FR-20d),
-- when late confirmation closes (FR-30b), late / withdrawn / missed markers,
-- and an audit trail of status changes now that dose rows are mutable (FR-21a).

-- NFR-31: one place for the "confirm opens this long before a clock dose" rule.
alter table system_timing
  add column opens_before_minutes smallint not null default 60
    check (opens_before_minutes between 0 and 240);

-- ---------------------------------------------------------------------------
-- dose_events: new columns
-- ---------------------------------------------------------------------------

alter table dose_events
  add column priority       priority_level,
  -- A reducing-dose step's amount on the day; null means medications.dosage.
  add column dosage         text check (dosage is null or length(btrim(dosage)) between 1 and 60),
  add column confirmed_late boolean not null default false,
  -- The last Undo (FR-21a). A withdrawn dose never alerts the companion.
  add column withdrawn_at   timestamptz,
  -- Stamped when the scheduler records pending -> missed.
  add column missed_at      timestamptz;

update dose_events d
   set priority = m.priority
  from medications m
 where m.id = d.medication_id;

alter table dose_events
  alter column priority set not null,
  add constraint dose_events_late_ck check (not confirmed_late or status = 'confirmed');

-- The priority snapshot is taken when the dose is generated (C5).
create or replace function dose_events_fill_priority()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.priority is null then
    select m.priority into new.priority from medications m where m.id = new.medication_id;
  end if;
  return new;
end;
$$;

create trigger dose_events_fill_priority
  before insert on dose_events
  for each row execute function dose_events_fill_priority();

-- The scheduler's markMissed only flips status; the time is stamped here.
create or replace function dose_events_stamp_missed()
returns trigger
language plpgsql
as $$
begin
  if old.status = 'pending' and new.status = 'missed' and new.missed_at is null then
    new.missed_at := now();
  end if;
  return new;
end;
$$;

create trigger dose_events_stamp_missed
  before update of status on dose_events
  for each row execute function dose_events_stamp_missed();

-- ---------------------------------------------------------------------------
-- Status history (FR-21a audit trail)
-- ---------------------------------------------------------------------------

create table dose_status_history (
  id            uuid        primary key default gen_random_uuid(),
  dose_event_id uuid        not null references dose_events (id) on delete cascade,
  owner_id      uuid        not null,
  old_status    dose_status,
  new_status    dose_status not null,
  changed_at    timestamptz not null default now(),
  is_withdrawal boolean     not null default false
);

create index dose_status_history_dose_idx on dose_status_history (dose_event_id, changed_at);

alter table dose_status_history enable row level security;
revoke all on dose_status_history from anon;

create policy dose_status_history_select_own on dose_status_history
  for select to authenticated
  using (owner_id = auth.uid());

create or replace function dose_events_record_history()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status is distinct from old.status then
    insert into dose_status_history (dose_event_id, owner_id, old_status, new_status, is_withdrawal)
    values (new.id, new.owner_id, old.status, new.status,
            old.status = 'confirmed' and new.status = 'pending');
  end if;
  return new;
end;
$$;

create trigger dose_events_record_history
  after update of status on dose_events
  for each row execute function dose_events_record_history();

-- ---------------------------------------------------------------------------
-- Timing functions
-- ---------------------------------------------------------------------------

-- Grace now comes from the dose's own priority snapshot (C5).
create or replace function grace_deadline(p_dose dose_events)
returns timestamptz
language sql
stable
as $$
  select coalesce(p_dose.window_ends_at, p_dose.scheduled_for) + grace_period(p_dose.priority);
$$;

-- When "I took this" becomes available (FR-20d): an hour before a clock dose,
-- the start of the window for a window dose.
create or replace function dose_opens_at(d dose_events)
returns timestamptz
language sql
stable
as $$
  select case
           when d.schedule_kind = 'clock'
             then d.scheduled_for - make_interval(mins => t.opens_before_minutes)
           else d.scheduled_for
         end
  from system_timing t
  where t.id;
$$;

-- Late confirmation closes at the next dose of the same medicine or at the
-- start of the next local day, whichever is earlier (FR-30b).
create or replace function dose_late_deadline(d dose_events)
returns timestamptz
language sql
stable
as $$
  select least(
    coalesce(
      (select min(n.scheduled_for) from dose_events n
        where n.medication_id = d.medication_id and n.scheduled_for > d.scheduled_for),
      'infinity'::timestamptz),
    (date_trunc('day', d.scheduled_for at time zone tz.name) + interval '1 day') at time zone tz.name
  )
  from (select coalesce((select p.timezone from profiles p where p.id = d.owner_id),
                        'Asia/Manila') as name) tz;
$$;

-- ---------------------------------------------------------------------------
-- Inventory follows an Undo (FR-36)
-- ---------------------------------------------------------------------------

create or replace function increment_inventory_on_withdraw()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.status = 'confirmed' and new.status = 'pending' then
    update inventory
       set remaining_units = remaining_units + 1
     where medication_id = new.medication_id;

    if found then
      insert into inventory_transactions (medication_id, delta, reason, dose_event_id)
      values (new.medication_id, 1, 'dose_unconfirmed', new.id);
    end if;
  end if;
  return new;
end;
$$;

create trigger dose_events_increment_inventory_on_withdraw
  after update of status on dose_events
  for each row execute function increment_inventory_on_withdraw();

revoke all on function dose_events_fill_priority()       from public, anon, authenticated;
revoke all on function dose_events_record_history()      from public, anon, authenticated;
revoke all on function increment_inventory_on_withdraw() from public, anon, authenticated;
