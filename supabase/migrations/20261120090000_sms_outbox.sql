-- Medify — iteration 13, migration 1: the text-message ledger (plan D1, D2)
--
-- Every text the server hands to the SMS gateway has one row here: the due-dose prompt of
-- FR-27, the companion alerts of FR-32 and FR-33, the FR-30c follow-up and the FR-06 pairing
-- notices. The row is queued in the same transaction as the thing it reports, so a notice can
-- never exist without its text being queued; the scheduler hands it over and records the
-- gateway's answer (NFR-06 and NFR-09 are measured at that hand-off).
--
-- No phone number and no message text are stored. The number is read when the text is handed
-- over, and the text is built by the server from the notice payload. Rows go with either
-- account by cascade (NFR-21).

create type sms_kind as enum ('due_prompt', 'companion_alert', 'alert_followup', 'pairing_notice');
create type sms_status as enum ('queued', 'sending', 'accepted', 'not_accepted', 'failed', 'cancelled');

create table sms_messages (
  id            uuid        primary key default gen_random_uuid(),
  kind          sms_kind    not null,
  recipient_id  uuid        not null references profiles (id) on delete cascade,
  dose_event_id uuid        references dose_events (id) on delete cascade,
  notice_id     uuid        references notices (id) on delete cascade,
  -- The moment the requirement measures from: the scheduled time (NFR-06), the end of the
  -- grace period or of the escalation interval (NFR-09), or the notice's time.
  due_at        timestamptz not null,
  created_at    timestamptz not null default now(),
  status        sms_status  not null default 'queued',
  attempts      smallint    not null default 0 check (attempts between 0 and 10),
  claimed_at    timestamptz,
  -- When the gateway answered, accepted or not.
  handed_off_at timestamptz,
  gateway       text        check (gateway is null or length(gateway) <= 40),
  gateway_ref   text        check (gateway_ref is null or length(gateway_ref) <= 200),
  last_error    text        check (last_error is null or length(last_error) <= 200),
  cancel_reason text        check (cancel_reason is null or length(cancel_reason) <= 40),
  constraint sms_messages_shape_ck check (
    case kind
      when 'due_prompt' then dose_event_id is not null and notice_id is null
      when 'pairing_notice' then notice_id is not null
      else notice_id is not null and dose_event_id is not null
    end),
  constraint sms_messages_cancel_ck check ((status = 'cancelled') = (cancel_reason is not null)),
  constraint sms_messages_handoff_ck check (
    (status in ('accepted', 'not_accepted')) = (handed_off_at is not null))
);

create unique index sms_messages_notice_uq on sms_messages (notice_id) where notice_id is not null;
create unique index sms_messages_prompt_uq on sms_messages (dose_event_id) where kind = 'due_prompt';
create index sms_messages_work_idx on sms_messages (due_at) where status in ('queued', 'sending');
create index sms_messages_dose_idx on sms_messages (dose_event_id, recipient_id) where dose_event_id is not null;
create index sms_messages_recipient_idx on sms_messages (recipient_id);

alter table sms_messages enable row level security;
revoke all on sms_messages from public, anon, authenticated;

comment on table sms_messages is
  'One row per text handed to the SMS gateway (FR-27, FR-32, FR-33, FR-30c, FR-06), with the gateway''s answer. No number, no text. Service role only.';

-- ---------------------------------------------------------------------------
-- Every notice is also texted (plan D2)
-- ---------------------------------------------------------------------------

create or replace function notices_enqueue_sms()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_kind sms_kind;
  v_due  timestamptz := new.created_at;
  d      dose_events;
begin
  v_kind := case new.kind
              when 'dose_not_confirmed' then 'companion_alert'
              when 'dose_confirmed_late' then 'alert_followup'
              else 'pairing_notice'
            end::sms_kind;

  if v_kind = 'companion_alert' then
    select * into d from dose_events where id = new.dose_event_id;
    if found then
      -- NFR-09 runs from the end of the grace period (stage 1) or of the escalation (stage 2).
      v_due := grace_deadline(d);
      if coalesce((new.payload->>'stage')::int, 1) = 2 then
        v_due := v_due + make_interval(mins => (select t.escalation_minutes from system_timing t where t.id));
      end if;
    end if;
  end if;

  if v_kind <> 'pairing_notice' and new.dose_event_id is null then
    return null;  -- a dose notice without its dose cannot be texted; the shape check would refuse it
  end if;

  insert into sms_messages (kind, recipient_id, dose_event_id, notice_id, due_at)
  values (v_kind, new.recipient_id, new.dose_event_id, new.id, v_due)
  on conflict do nothing;
  return null;
end;
$$;

create trigger notices_enqueue_sms
  after insert on notices
  for each row execute function notices_enqueue_sms();

revoke all on function notices_enqueue_sms() from public, anon, authenticated;
