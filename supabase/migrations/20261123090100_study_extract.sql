-- Medify — iteration 16, migration 2: the de-identified study extract (plan D5; pp. 121-122)
--
-- p. 122: "the researchers export from the server only the fields that the analysis plan calls
-- for: the dispatch and receipt timestamps, the alert delivery status, and the gateway
-- acceptance status. In the extract, every record uses a respondent identification code instead
-- of an account identifier, and no names or mobile numbers are included." p. 120: "The export
-- carries no medication name, dosage or schedule."
--
-- The researchers pass the list of participants' numbers and their codes; only those accounts
-- appear. The columns are fixed here, so the command that writes the file cannot add one.
-- Left out on purpose: every id, name and number, due_at and any dose time (the schedule), the
-- payload (the medicine), the gateway's name and reference, and last_error (a gateway error
-- can quote the number). Service role only (the deployment credentials, p. 120).

create or replace function study_extract(p_codes jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_entry   jsonb;
  v_phone   text;
  v_code    text;
  v_phones  text[] := '{}';
  v_codes   text[] := '{}';
  v_rows    jsonb;
  v_unmatch jsonb;
begin
  if p_codes is null or jsonb_typeof(p_codes) <> 'array'
     or jsonb_array_length(p_codes) not between 1 and 500 then
    raise exception 'codes must be a list of 1 to 500 entries' using errcode = 'MDV01';
  end if;

  for v_entry in select e from jsonb_array_elements(p_codes) e loop
    if jsonb_typeof(v_entry) <> 'object' then
      raise exception 'each entry must have a phone and a code' using errcode = 'MDV01';
    end if;
    v_phone := normalize_ph_mobile(v_entry->>'phone');
    v_code := v_entry->>'code';
    if v_phone is null then
      raise exception 'an entry has an invalid number' using errcode = 'MDV01';
    end if;
    if v_code is null or v_code !~ '^[A-Za-z0-9_-]{1,16}$' then
      raise exception 'a code must be 1 to 16 letters, digits, - or _' using errcode = 'MDV01';
    end if;
    if v_phone = any (v_phones) or v_code = any (v_codes) then
      raise exception 'a number or a code is listed twice' using errcode = 'MDV01';
    end if;
    v_phones := v_phones || v_phone;
    v_codes := v_codes || v_code;
  end loop;

  with listed as (
    select u.id as account_id, c.code
      from unnest(v_phones, v_codes) as c(phone, code)
      join auth.users u on u.phone_confirmed_at is not null and normalize_ph_mobile(u.phone) = c.phone
  ),
  unmatched as (
    select c.code from unnest(v_codes) as c(code)
     where not exists (select 1 from listed l where l.code = c.code)
  ),
  x as (
    select m.kind::text                                              as message_kind,
           case when m.kind = 'pairing_notice' then n.kind::text end as notice_kind,
           rc.code                                                   as respondent_code,
           sc.code                                                   as subject_code,
           a.stage                                                   as stage,
           a.was_unverified                                          as unverified,
           m.created_at                                              as queued_at,
           m.handed_off_at                                           as handed_off_at,
           round(extract(epoch from (m.handed_off_at - m.due_at))::numeric, 3) as seconds_to_hand_off,
           m.status::text                                            as gateway_status,
           m.cancel_reason                                           as cancel_reason,
           m.attempts                                                as attempts,
           a.dispatched_at                                           as alert_dispatched_at,
           a.delivery_status::text                                   as alert_delivery_status,
           n.read_at                                                 as read_in_app_at,
           m.id                                                      as ord
      from sms_messages m
      join listed rc on rc.account_id = m.recipient_id
      left join notices n on n.id = m.notice_id
      left join alerts a on a.id = n.alert_id
      left join dose_events d on d.id = m.dose_event_id
      left join listed sc on sc.account_id = d.owner_id
  )
  -- ord only breaks ties in the order; it never leaves this function.
  select (select coalesce(jsonb_agg(u.code order by u.code), '[]'::jsonb) from unmatched u),
         (select coalesce(jsonb_agg(to_jsonb(x) - 'ord' order by x.queued_at, x.ord), '[]'::jsonb) from x)
    into v_unmatch, v_rows;

  return jsonb_build_object('unmatched', v_unmatch, 'rows', v_rows);
end;
$$;

revoke all on function study_extract(jsonb) from public, anon, authenticated;
grant execute on function study_extract(jsonb) to service_role;
