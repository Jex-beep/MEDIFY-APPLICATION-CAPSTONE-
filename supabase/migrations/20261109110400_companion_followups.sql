-- Medify — iteration 4, migration 5: companion follow-ups (review round 1)
--
-- 1. issue_companion_alert never runs with p_now in the future: p_now := least(p_now, now()).
--    The body is otherwise identical to migration 3.
-- 2. An ended pairing (revoked or declined) loses its pairing_signals row, so a former companion
--    holds no signal row at all. The former companion's open view still flips at once: their
--    realtime subscription on pairings (companion_id = me) sees the status change.

create or replace function issue_companion_alert(
  p_dose_event_id uuid,
  p_stage         int,
  p_unverified    boolean,
  p_now           timestamptz default now()
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_med     uuid;
  m         medications;
  d         dose_events;
  v_pair    pairings;
  v_grace   timestamptz;
  v_alert   uuid;
  v_notice  uuid;
  v_payload jsonb;
begin
  -- Never evaluate an alert "from the future": a caller cannot pre-issue one (review).
  p_now := least(coalesce(p_now, now()), now());
  if p_stage not in (1, 2) then
    raise exception 'stage must be 1 or 2' using errcode = 'MDV01';
  end if;

  select medication_id into v_med from dose_events where id = p_dose_event_id;
  if not found then
    return jsonb_build_object('issued', false, 'reason', 'resolved');
  end if;
  -- Lock order: medication, then dose. The same order as confirm_dose (lock_dose_for_write),
  -- so a confirmation and an alert for one dose serialise and cannot deadlock (C16).
  select * into m from medications where id = v_med for update;
  select * into d from dose_events where id = p_dose_event_id for update;

  if d.status not in ('pending', 'missed') or d.withdrawn_at is not null then
    return jsonb_build_object('issued', false, 'reason', 'resolved');
  end if;
  if not is_account_active(d.owner_id) then
    return jsonb_build_object('issued', false, 'reason', 'owner_inactive');
  end if;
  v_grace := grace_deadline(d);
  if p_now < v_grace or (p_stage = 2 and p_now < v_grace
       + make_interval(mins => (select t.escalation_minutes from system_timing t where t.id))) then
    return jsonb_build_object('issued', false, 'reason', 'not_due');
  end if;

  -- The one live, active pairing with an active companion account (C14, C24).
  select p.* into v_pair from pairings p
   where p.primary_user_id = d.owner_id and p.status = 'active'
     and is_account_active(p.companion_id);
  if not found then
    return jsonb_build_object('issued', false, 'reason', 'no_companion');
  end if;
  if v_pair.active_since > v_grace then
    return jsonb_build_object('issued', false, 'reason', 'before_pairing');
  end if;
  -- FR-33: the escalation goes to the same companion as the first alert.
  if p_stage = 2 and not exists (
       select 1 from alerts a where a.dose_event_id = d.id and a.stage = 1 and a.pairing_id = v_pair.id) then
    return jsonb_build_object('issued', false, 'reason', 'different_companion');
  end if;

  insert into alerts (dose_event_id, pairing_id, primary_user_id, stage, dispatched_at,
                      delivery_status, was_unverified, disclosed_medication_name)
  values (d.id, v_pair.id, d.owner_id, p_stage, p_now, 'sent', coalesce(p_unverified, false), true)
  on conflict (dose_event_id, stage) do nothing
  returning id into v_alert;
  if v_alert is null then
    return jsonb_build_object('issued', false, 'reason', 'already_sent');
  end if;

  -- Exactly the FR-34 fields plus the stage and the unverified flag. No form, no priority.
  v_payload := dose_notice_base(d, m)
    || jsonb_build_object('stage', p_stage, 'unverified', coalesce(p_unverified, false));
  insert into notices (recipient_id, kind, pairing_id, alert_id, dose_event_id, payload, created_at)
  values (v_pair.companion_id, 'dose_not_confirmed', v_pair.id, v_alert, d.id, v_payload, p_now)
  returning id into v_notice;

  return jsonb_build_object('issued', true, 'alert_id', v_alert, 'notice_id', v_notice,
                            'companion_id', v_pair.companion_id, 'payload', v_payload);
end;
$$;

create or replace function pairings_drop_signal()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.status in ('revoked', 'declined') and old.status is distinct from new.status then
    delete from pairing_signals where pairing_id = new.id;
  end if;
  return null;
end;
$$;

create trigger pairings_drop_signal
  after update of status on pairings
  for each row execute function pairings_drop_signal();

-- Rows of pairings that ended before this migration.
delete from pairing_signals s
 using pairings p
 where p.id = s.pairing_id and p.status in ('revoked', 'declined');

revoke all on function pairings_drop_signal() from public, anon, authenticated;
revoke all on function issue_companion_alert(uuid, int, boolean, timestamptz) from public, anon, authenticated;
grant execute on function issue_companion_alert(uuid, int, boolean, timestamptz) to service_role;
