-- Medify — iteration 13, migration 2: claiming, checking and recording texts (plan D3 to D7)
--
-- Service role only. Every function clamps a future p_now to now(), so nothing can be claimed
-- "from the future". The server builds the text; these functions decide whether it may go.

-- ---------------------------------------------------------------------------
-- D3. The due-dose prompt (FR-27, FR-29; C87)
-- ---------------------------------------------------------------------------

create or replace function claim_due_prompt(p_dose_event_id uuid, p_now timestamptz default now())
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_med   uuid;
  m       medications;
  d       dose_events;
  v_claim uuid;
  v_phone text;
begin
  p_now := least(coalesce(p_now, now()), now());

  select medication_id into v_med from dose_events where id = p_dose_event_id;
  if not found then
    return jsonb_build_object('claimed', false, 'reason', 'gone');
  end if;
  -- Lock order: medication, then dose, as every dose write does.
  select * into m from medications where id = v_med for update;
  select * into d from dose_events where id = p_dose_event_id for update;

  if d.status <> 'pending' or d.withdrawn_at is not null then
    return jsonb_build_object('claimed', false, 'reason', 'resolved');
  end if;
  if m.stopped_at is not null then
    return jsonb_build_object('claimed', false, 'reason', 'stopped');
  end if;
  if not is_account_active(d.owner_id) then
    return jsonb_build_object('claimed', false, 'reason', 'owner_inactive');
  end if;
  if p_now < d.scheduled_for then
    return jsonb_build_object('claimed', false, 'reason', 'not_due');
  end if;
  if p_now >= grace_deadline(d) then
    return jsonb_build_object('claimed', false, 'reason', 'too_late');
  end if;
  -- "Time for your medicine" while the duplicate guard runs invites a double dose. Nothing is
  -- written, so the next pass asks again and the prompt goes when the guard ends.
  if exists (select 1 from dose_guard_conflict_at(d, p_now, false)) then
    return jsonb_build_object('claimed', false, 'reason', 'guarded');
  end if;

  insert into notification_dispatches (kind, account_id, dose_event_id, reference_time, dispatched_at)
  values ('due_dose', d.owner_id, d.id, d.scheduled_for, p_now)
  on conflict (dose_event_id, kind) where dose_event_id is not null do nothing
  returning id into v_claim;
  if v_claim is null then
    return jsonb_build_object('claimed', false, 'reason', 'already_sent');
  end if;

  select contact_number into v_phone from profiles where id = d.owner_id;
  if v_phone is not null then
    insert into sms_messages (kind, recipient_id, dose_event_id, due_at)
    values ('due_prompt', d.owner_id, d.id, d.scheduled_for)
    on conflict do nothing;
  end if;
  return jsonb_build_object('claimed', true, 'sms', v_phone is not null);
end;
$$;

-- ---------------------------------------------------------------------------
-- D5. Whether a queued text may still go. Null = it may; otherwise the reason it may not.
-- ---------------------------------------------------------------------------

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

-- What the server needs to build the text. The payload is the notice's (the audited FR-34
-- facts) or, for a prompt, the same dose facts for the person's own phone.
create or replace function sms_message_facts(r sms_messages)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  d dose_events;
  m medications;
  n notices;
  v_tz_owner uuid := r.recipient_id;
  v_payload jsonb;
begin
  if r.kind = 'due_prompt' then
    select * into d from dose_events where id = r.dose_event_id;
    select * into m from medications where id = d.medication_id;
    v_payload := dose_notice_base(d, m);
  else
    select * into n from notices where id = r.notice_id;
    v_payload := n.payload;
    if r.dose_event_id is not null then
      select owner_id into v_tz_owner from dose_events where id = r.dose_event_id;
    end if;
  end if;
  return jsonb_build_object(
    'id', r.id, 'kind', r.kind, 'notice_kind', n.kind, 'payload', v_payload,
    'phone', (select contact_number from profiles where id = r.recipient_id),
    'timezone', coalesce((select timezone from profiles where id = v_tz_owner), 'Asia/Manila'));
end;
$$;

-- ---------------------------------------------------------------------------
-- D4. Taking texts to hand over
-- ---------------------------------------------------------------------------

create or replace function claim_sms_batch(p_now timestamptz default now(), p_limit int default 50)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  r        sms_messages;
  v_reason text;
  v_out    jsonb := '[]'::jsonb;
  c_max    constant int := 5;
  c_stuck  constant interval := interval '5 minutes';
begin
  p_now := least(coalesce(p_now, now()), now());
  p_limit := greatest(1, least(coalesce(p_limit, 50), 200));

  -- A pass that died after five tries: give up on the text, visibly.
  update sms_messages
     set status = 'failed', last_error = coalesce(last_error, 'no answer recorded')
   where status = 'sending' and attempts >= c_max and claimed_at < p_now - c_stuck;

  for r in
    select s.* from sms_messages s
     where (s.status = 'queued'
            or (s.status = 'sending' and s.claimed_at < p_now - c_stuck and s.attempts < c_max))
       and s.due_at <= p_now
       -- A follow-up never overtakes its alert text (C89).
       and not (s.kind = 'alert_followup' and exists (
             select 1 from sms_messages a
              where a.kind = 'companion_alert' and a.dose_event_id = s.dose_event_id
                and a.recipient_id = s.recipient_id and a.status in ('queued', 'sending')))
     order by s.due_at, s.created_at
     limit p_limit
     for update of s skip locked
  loop
    v_reason := sms_cancel_reason(r, p_now);
    if v_reason is not null then
      update sms_messages set status = 'cancelled', cancel_reason = v_reason where id = r.id;
      continue;
    end if;
    update sms_messages
       set status = 'sending', claimed_at = p_now, attempts = attempts + 1
     where id = r.id;
    v_out := v_out || jsonb_build_array(sms_message_facts(r) || jsonb_build_object('attempt', r.attempts + 1));
  end loop;
  return v_out;
end;
$$;

-- ---------------------------------------------------------------------------
-- D6. The gateway's answer
-- ---------------------------------------------------------------------------

create or replace function record_sms_result(
  p_id        uuid,
  p_attempt   int,
  p_outcome   text,
  p_gateway   text,
  p_reference text default null,
  p_error     text default null,
  p_now       timestamptz default now()
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  r     sms_messages;
  c_max constant int := 5;
  v_status sms_status;
begin
  p_now := least(coalesce(p_now, now()), now());
  if p_outcome is null or p_outcome not in ('accepted', 'not_accepted', 'error') then
    raise exception 'unknown outcome' using errcode = 'MDV01';
  end if;

  select * into r from sms_messages where id = p_id for update;
  if not found then
    return jsonb_build_object('recorded', false, 'reason', 'gone');
  end if;
  if r.status <> 'sending' or r.attempts <> p_attempt then
    return jsonb_build_object('recorded', false, 'reason', 'stale');
  end if;

  v_status := case p_outcome
                when 'accepted' then 'accepted'
                when 'not_accepted' then 'not_accepted'
                when 'error' then case when r.attempts >= c_max then 'failed' else 'queued' end
              end::sms_status;

  update sms_messages
     set status        = v_status,
         handed_off_at = case when p_outcome = 'error' then null else p_now end,
         gateway       = left(p_gateway, 40),
         gateway_ref   = case when p_outcome = 'error' then gateway_ref else left(p_reference, 200) end,
         last_error    = case when p_outcome = 'error' then left(coalesce(p_error, 'unknown error'), 200)
                              else last_error end
   where id = p_id;
  return jsonb_build_object('recorded', true, 'status', v_status);
end;
$$;

-- ---------------------------------------------------------------------------
-- D7. Timing evidence for NFR-06 (due_prompt) and NFR-09 (companion_alert)
-- ---------------------------------------------------------------------------

create view v_sms_timing
with (security_invoker = true)
as
select s.id, s.kind, s.status, s.due_at, s.handed_off_at,
       round(extract(epoch from (s.handed_off_at - s.due_at))::numeric, 1) as seconds_to_hand_off
  from sms_messages s;

revoke all on v_sms_timing from public, anon, authenticated;
grant select on v_sms_timing to service_role;
grant select, insert, update, delete on sms_messages to service_role;

comment on view v_sms_timing is
  'Seconds from the moment a text was owed to the gateway''s answer (NFR-06, NFR-09).';

revoke all on function claim_due_prompt(uuid, timestamptz)              from public, anon, authenticated;
revoke all on function sms_cancel_reason(sms_messages, timestamptz)     from public, anon, authenticated, service_role;
revoke all on function sms_message_facts(sms_messages)                  from public, anon, authenticated, service_role;
revoke all on function claim_sms_batch(timestamptz, int)                from public, anon, authenticated;
revoke all on function record_sms_result(uuid, int, text, text, text, text, timestamptz)
  from public, anon, authenticated;
grant execute on function claim_due_prompt(uuid, timestamptz)           to service_role;
grant execute on function claim_sms_batch(timestamptz, int)             to service_role;
grant execute on function record_sms_result(uuid, int, text, text, text, text, timestamptz) to service_role;
