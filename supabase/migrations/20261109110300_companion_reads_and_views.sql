-- Medify — iteration 4, migration 4: companion reads and views (plan D5, D9, D11)
--
-- Fixes C19 (companions had no read path) without adding any RLS policy to an owner table:
-- companion reads go only through the two view-only RPCs below, which project exactly the
-- FR-25 fields. Today and Medicines read through RLS without an owner filter, so a policy
-- would have mixed another person's rows into them; the RPCs keep the disclosure in one
-- auditable place.
--
-- Access is re-checked on every call, so a pause, an end or a suspended account takes
-- effect on the very next read (D5).

-- Returns the primary user's id, or raises MDP01. Internal: granted to nobody.
create or replace function companion_access_ok(p_pairing_id uuid)
returns uuid
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_owner uuid;
begin
  select p.primary_user_id into v_owner
    from pairings p
   where p.id = p_pairing_id
     and p.companion_id = auth.uid()
     and p.status = 'active'
     and is_account_active(p.primary_user_id)
     and is_account_active(p.companion_id);
  if v_owner is null then
    raise exception 'pairing not found' using errcode = 'MDP01';
  end if;
  return v_owner;
end;
$$;

-- The primary user's current medicines: no inventory, no versions, no history.
create or replace function companion_medicines(p_pairing_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_owner uuid := companion_access_ok(p_pairing_id);
begin
  -- This function runs as its owner and bypasses RLS: the owner_id filter is the only guard.
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', m.id, 'name', m.name, 'dosage', m.dosage, 'form', m.form,
             'meal_requirement', m.meal_requirement, 'priority', m.priority,
             'is_as_needed', m.is_as_needed, 'regimen', medication_regimen_json(m.id))
           order by m.name, m.id)
      from medications m
     where m.owner_id = v_owner and m.stopped_at is null), '[]'::jsonb);
end;
$$;

-- The primary user's scheduled doses in [p_from, p_to), at most 48 hours.
create or replace function companion_day_doses(p_pairing_id uuid, p_from timestamptz, p_to timestamptz)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_owner uuid := companion_access_ok(p_pairing_id);
begin
  if p_from is null or p_to is null or p_to <= p_from or p_to - p_from > interval '48 hours' then
    raise exception 'range must be within 48 hours' using errcode = 'MDV01';
  end if;
  -- v_day_doses is security_invoker, and this function runs as its owner, so RLS does not
  -- apply here: the explicit owner_id filter is mandatory and is the only guard.
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', v.id, 'medication_id', v.medication_id, 'medication_name', v.medication_name,
             'dosage', v.dosage, 'scheduled_for', v.scheduled_for, 'window_ends_at', v.window_ends_at,
             'schedule_kind', v.schedule_kind, 'window_name', v.window_name,
             'card_state', v.card_state, 'opens_at', v.opens_at, 'confirmed_at', v.confirmed_at,
             'skipped_at', v.skipped_at, 'confirmed_late', v.confirmed_late)
           order by v.scheduled_for, v.medication_name)
      from v_day_doses v
     where v.owner_id = v_owner
       and not v.is_as_needed
       and v.scheduled_for >= p_from
       and v.scheduled_for < p_to), '[]'::jsonb);
end;
$$;

-- ---------------------------------------------------------------------------
-- v_scheduler_doses (D9): same columns, a real sync time, and who would be alerted
-- ---------------------------------------------------------------------------

create or replace view v_scheduler_doses
with (security_invoker = true)
as
select
  d.id,
  d.owner_id,
  d.medication_id,
  d.scheduled_for,
  d.window_ends_at,
  d.schedule_kind,
  d.status,

  m.name                                       as medication_name,
  d.priority,
  m.disclose_name_in_alerts,

  coalesce(d.window_ends_at, d.scheduled_for)  as grace_starts_at,
  grace_deadline(d)                            as grace_deadline,

  p.display_name                               as owner_display_name,
  p.timezone                                   as owner_timezone,

  -- Devices or the app's sync heartbeat, whichever is later (C18). greatest() skips nulls.
  greatest(
    (select max(dv.last_synced_at) from devices dv where dv.account_id = d.owner_id),
    (select sy.last_synced_at from account_sync sy where sy.account_id = d.owner_id)
  )                                            as owner_last_synced_at,

  exists (
    select 1 from notification_dispatches nd
    where nd.dose_event_id = d.id and nd.kind = 'due_dose'
  )                                            as prompt_sent,

  (select count(*) from alerts a where a.dose_event_id = d.id)::int
                                               as alert_stages_sent,

  exists (
    select 1 from pairings pr
     join account_status cs on cs.account_id = pr.companion_id and cs.state = 'active'
    where pr.primary_user_id = d.owner_id and pr.status = 'active'
  )                                            as has_alert_recipient

from dose_events d
join medications    m on m.id = d.medication_id
join profiles       p on p.id = d.owner_id
join account_status s on s.account_id = d.owner_id and s.state = 'active'
where d.status in ('pending', 'missed')
  and d.withdrawn_at is null;

-- ---------------------------------------------------------------------------
-- v_day_doses (D11): same columns and card_state, plus companion_will_hear_late
-- ---------------------------------------------------------------------------

create or replace view v_day_doses
with (security_invoker = true)
as
select
  s.*,
  case when s.card_state = 'notConfirmed' then s.blocking_guard_until end as late_opens_at,
  case when s.card_state = 'notConfirmed' then companion_will_hear_late(s.id) else false end
                                    as companion_will_hear_late
from (
  select
    d.id,
    d.owner_id,
    d.medication_id,
    d.scheduled_for,
    d.window_ends_at,
    d.schedule_kind,
    d.window_name,
    d.status,
    d.confirmed_at,
    d.skipped_at,
    d.confirmed_late,
    d.withdrawn_at,

    m.name                            as medication_name,
    coalesce(d.dosage, m.dosage)      as dosage,
    m.form,
    m.meal_requirement,
    d.priority,
    m.regimen_type,
    m.is_as_needed,
    m.interval_hours,
    m.stopped_at,

    dose_opens_at(d)                  as opens_at,
    grace_deadline(d)                 as grace_deadline,
    dose_late_deadline(d)             as late_deadline,
    guard_until(d.id)                 as own_guard_until,

    g.confirmed_at                    as blocked_by_logged_at,
    g.guard_until                     as blocking_guard_until,

    -- Truthful since C15: an alerts row exists only with its delivered in-app notice.
    (select min(a.dispatched_at) from alerts a where a.dose_event_id = d.id)
                                      as companion_notified_at,

    case
      when d.status = 'skipped' then 'skipped'
      when d.status = 'confirmed' and d.confirmed_late then 'confirmedLate'
      when d.status = 'confirmed' then
        case when guard_until(d.id) > now() then 'loggedRecently' else 'confirmed' end
      when d.status = 'missed' then 'notConfirmed'
      when d.withdrawn_at is not null then
        case when now() >= dose_late_deadline(d) then 'notConfirmed'
             when g.guard_until is not null then 'guardBlocked'
             else 'due' end
      when now() >= grace_deadline(d) then 'notConfirmed'
      when now() < dose_opens_at(d) then 'notYetOpen'
      when g.guard_until is not null then 'guardBlocked'
      else 'due'
    end                               as card_state
  from dose_events d
  join medications m on m.id = d.medication_id
  -- The same medicine's latest confirmation on another dose, while its guard runs.
  left join lateral (
    select x.confirmed_at, x.guard_until
    from (
      select c.confirmed_at, guard_until(c.id) as guard_until
      from dose_events c
      where c.medication_id = d.medication_id
        and c.status = 'confirmed'
        and c.id <> d.id
      order by c.confirmed_at desc
      limit 1
    ) x
    where x.guard_until > now()
  ) g on true
) s;

-- ---------------------------------------------------------------------------
-- Realtime and grants
-- ---------------------------------------------------------------------------

do $$
declare
  v_table text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach v_table in array array['pairings', 'notices', 'pairing_signals'] loop
      if not exists (select 1 from pg_publication_tables
                      where pubname = 'supabase_realtime' and schemaname = 'public'
                        and tablename = v_table) then
        execute format('alter publication supabase_realtime add table public.%I', v_table);
      end if;
    end loop;
  end if;
end
$$;

revoke all on v_day_doses, v_scheduler_doses from anon;

revoke all on function companion_access_ok(uuid) from public, anon, authenticated;
revoke all on function companion_medicines(uuid) from public, anon;
revoke all on function companion_day_doses(uuid, timestamptz, timestamptz) from public, anon;
grant execute on function companion_medicines(uuid) to authenticated;
grant execute on function companion_day_doses(uuid, timestamptz, timestamptz) to authenticated;
