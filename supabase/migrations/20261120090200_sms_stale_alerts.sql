-- Medify — iteration 13, migration 3: an alert text more than the escalation interval late is
-- not sent (plan D5, lead build note)
--
-- An alert is queued as a text in the pass that issues it, so a text normally goes within the
-- minute. One that has waited longer than the escalation interval (60 minutes by default) is
-- stale: by then the escalation has its own text, and a text about an hours-old dose (a server
-- that was stopped, a restored database, demo data) would alarm a companion for nothing.
-- It is cancelled as 'stale'. The in-app alert is unaffected. Otherwise identical to
-- migration 2.

create or replace function sms_cancel_reason(r sms_messages, p_now timestamptz)
returns text
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  d      dose_events;
  m      medications;
  n      notices;
  v_pair pairings;
begin
  if not is_account_active(r.recipient_id) then
    return 'recipient_inactive';
  end if;
  if (select contact_number from profiles where id = r.recipient_id) is null then
    return 'no_phone';
  end if;
  if r.kind = 'pairing_notice' then
    return null;
  end if;

  select * into d from dose_events where id = r.dose_event_id;
  if not found then
    return 'resolved';
  end if;

  if r.kind = 'due_prompt' then
    select * into m from medications where id = d.medication_id;
    if d.status <> 'pending' or d.withdrawn_at is not null then return 'resolved'; end if;
    if m.stopped_at is not null then return 'stopped'; end if;
    if p_now >= grace_deadline(d) then return 'too_late'; end if;
    return null;
  end if;

  select * into n from notices where id = r.notice_id;
  select * into v_pair from pairings where id = n.pairing_id;
  if v_pair.id is null or v_pair.status <> 'active' or v_pair.companion_id <> r.recipient_id then
    return 'pairing_ended';
  end if;

  if r.kind = 'companion_alert' then
    if d.status not in ('pending', 'missed') or d.withdrawn_at is not null then return 'resolved'; end if;
    if not is_account_active(d.owner_id) then return 'owner_inactive'; end if;
    if p_now > r.due_at + make_interval(mins => (select t.escalation_minutes from system_timing t where t.id)) then
      return 'stale';
    end if;
    return null;
  end if;

  -- alert_followup: only after an alert text for this dose reached this companion (C89).
  if not exists (select 1 from sms_messages a
                  where a.kind = 'companion_alert' and a.dose_event_id = r.dose_event_id
                    and a.recipient_id = r.recipient_id and a.status = 'accepted') then
    return 'alert_not_texted';
  end if;
  return null;
end;
$$;

revoke all on function sms_cancel_reason(sms_messages, timestamptz) from public, anon, authenticated, service_role;
