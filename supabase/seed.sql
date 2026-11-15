-- Medify — local demo data (plan D15)
--
-- Runs on `npx supabase db reset`, and again at any time with `npm run db:seed`.
-- Re-runnable: it deletes and recreates fixed-id demo users, and everything
-- they own goes with them by cascade. Local development only.
--
-- Every demo account signs in with its mobile number and the password
-- "medify-demo" (docs/dev/local-backend.md):
--   0917 000 0001  Rosa Dela Cruz  active, with medicines, 5 weeks of dose history and supply counts
--   0917 000 0002  Miguel Santos   active
--   0917 000 0003  Ana Reyes       deactivated          (Reactivate prompt)
--   0917 000 0004  Ben Cruz        deletion requested   (Cancel deletion prompt)
--   0917 000 0005  Carla Lim       deactivated by an administrator (also banned in GoTrue)
--   0917 000 0006  Dante Cruz      deletion requested, due an hour ago: the scheduler's first
--                                  purge run erases him and Miguel is told (iteration 7)
--   0917 000 0007  Lito Garcia     deletion requested (4 days)
--   0917 000 0008  Mara Torres     administrator
--   0917 000 0009  Jo Dela Cruz    administrator
--   0917 000 0024  Nena Ramos      deactivated almost a year ago: her 30-day warning is due
--                                  (FR-05a, iteration 12)
--   0917 000 0025  Oscar Lim       deactivated over a year ago and warned 35 days ago: the
--                                  scheduler's first purge run erases him (FR-05a)
--   Companions: Rosa <-> Miguel, Miguel -> Rosa (request), Rosa -> 0917 000 0011 (request),
--   Ana -> Miguel, Dante -> Miguel; see the last section. Five administrator actions are in
--   the audit log (fixed ids, so a re-run adds nothing: the log is append-only).

set timezone to 'Asia/Manila';

delete from auth.users
 where id in ('a0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000002',
              'a0000000-0000-4000-8000-000000000003', 'a0000000-0000-4000-8000-000000000004',
              'a0000000-0000-4000-8000-000000000005', 'a0000000-0000-4000-8000-000000000006',
              'a0000000-0000-4000-8000-000000000007', 'a0000000-0000-4000-8000-000000000008',
              'a0000000-0000-4000-8000-000000000009', 'a0000000-0000-4000-8000-00000000000a',
              'a0000000-0000-4000-8000-00000000000b')
    or phone in ('639170000001', '639170000002', '639170000003', '639170000004', '639170000005',
                 '639170000006', '639170000007', '639170000008', '639170000009', '639170000024',
                 '639170000025');

-- Phone users, as GoTrue stores them: phone without "+", confirmed, bcrypt
-- password, and empty-string token columns (NULL makes sign-in fail with 500).
with demo (id, phone, name) as (values
  ('a0000000-0000-4000-8000-000000000001'::uuid, '639170000001', 'Rosa Dela Cruz'),
  ('a0000000-0000-4000-8000-000000000002'::uuid, '639170000002', 'Miguel Santos'),
  ('a0000000-0000-4000-8000-000000000003'::uuid, '639170000003', 'Ana Reyes'),
  ('a0000000-0000-4000-8000-000000000004'::uuid, '639170000004', 'Ben Cruz'),
  ('a0000000-0000-4000-8000-000000000005'::uuid, '639170000005', 'Carla Lim'),
  ('a0000000-0000-4000-8000-000000000006'::uuid, '639170000006', 'Dante Cruz'),
  ('a0000000-0000-4000-8000-000000000007'::uuid, '639170000007', 'Lito Garcia'),
  ('a0000000-0000-4000-8000-000000000008'::uuid, '639170000008', 'Mara Torres'),
  ('a0000000-0000-4000-8000-000000000009'::uuid, '639170000009', 'Jo Dela Cruz'),
  ('a0000000-0000-4000-8000-00000000000a'::uuid, '639170000024', 'Nena Ramos'),
  ('a0000000-0000-4000-8000-00000000000b'::uuid, '639170000025', 'Oscar Lim')
)
insert into auth.users (
  instance_id, id, aud, role, phone, phone_confirmed_at, encrypted_password,
  created_at, updated_at, raw_app_meta_data, raw_user_meta_data, is_super_admin,
  confirmation_token, recovery_token, email_change, email_change_token_new,
  email_change_token_current, phone_change, phone_change_token, reauthentication_token
)
select '00000000-0000-0000-0000-000000000000', id, 'authenticated', 'authenticated',
       phone, now(), crypt('medify-demo', gen_salt('bf')), now(), now(),
       '{"provider":"phone","providers":["phone"]}',
       jsonb_build_object('display_name', name, 'timezone', 'Asia/Manila'), false,
       '', '', '', '', '', '', '', ''
from demo;

insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
select u.id::text, u.id,
       jsonb_build_object('sub', u.id::text, 'phone', u.phone, 'phone_verified', true),
       'phone', now(), now(), now()
from auth.users u
where u.id in ('a0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000002',
               'a0000000-0000-4000-8000-000000000003', 'a0000000-0000-4000-8000-000000000004',
               'a0000000-0000-4000-8000-000000000005', 'a0000000-0000-4000-8000-000000000006',
               'a0000000-0000-4000-8000-000000000007', 'a0000000-0000-4000-8000-000000000008',
               'a0000000-0000-4000-8000-000000000009', 'a0000000-0000-4000-8000-00000000000a',
               'a0000000-0000-4000-8000-00000000000b');

update account_status set state = 'deactivated', changed_at = now()
 where account_id = 'a0000000-0000-4000-8000-000000000003';
update account_status set state = 'deletion_requested', changed_at = now(),
       deletion_due_at = now() + interval '20 days'
 where account_id = 'a0000000-0000-4000-8000-000000000004';
update account_status set state = 'admin_deactivated', changed_at = now()
 where account_id = 'a0000000-0000-4000-8000-000000000005';
-- As an administrator's deactivation does (iteration 7, C50): GoTrue refuses Carla's sign-in.
update auth.users set banned_until = now() + interval '100 years'
 where id = 'a0000000-0000-4000-8000-000000000005';
-- Dante's 30 days are over: the scheduler's first purge run erases him (FR-05).
update account_status set state = 'deletion_requested', changed_at = now() - interval '30 days',
       deletion_due_at = now() - interval '1 hour'
 where account_id = 'a0000000-0000-4000-8000-000000000006';
update account_status set state = 'deletion_requested', changed_at = now() - interval '26 days',
       deletion_due_at = now() + interval '4 days'
 where account_id = 'a0000000-0000-4000-8000-000000000007';

-- FR-05a (iteration 12). Nena deactivated 20 days short of a year ago, so her warning is due:
-- the scheduler texts it (or holds it, with no SMS gateway) and nothing is erased.
update account_status set state = 'deactivated', changed_at = now() - interval '1 year' + interval '20 days',
       deactivated_at = now() - interval '1 year' + interval '20 days'
 where account_id = 'a0000000-0000-4000-8000-00000000000a';
-- Oscar deactivated a year and 40 days ago and was warned 35 days ago, with a last day five
-- days ago: the scheduler's first purge run erases him.
update account_status set state = 'deactivated', changed_at = now() - interval '1 year 40 days',
       deactivated_at = now() - interval '1 year 40 days'
 where account_id = 'a0000000-0000-4000-8000-00000000000b';
insert into account_purge_warnings
  (account_id, deactivated_at, keep_until, purge_not_before, claimed_at, sent_at, gateway_ref)
select account_id, deactivated_at, current_date - 5, (current_date - 4)::timestamp at time zone 'Asia/Manila',
       now() - interval '35 days', now() - interval '35 days', 'seed'
  from account_status where account_id = 'a0000000-0000-4000-8000-00000000000b';

-- Administrators (iteration 7): granted only by SQL like this, never from the app.
insert into admins (account_id, note)
values ('a0000000-0000-4000-8000-000000000008', 'seed'), ('a0000000-0000-4000-8000-000000000009', 'seed')
on conflict do nothing;

-- Five administrator actions (167). Fixed ids, so a re-run adds nothing: the log is append-only.
insert into admin_audit_log (id, created_at, admin_id, action, account_id) values
  ('ad000000-0000-4000-8000-000000000001', now() - interval '9 days 3 hours',
   'a0000000-0000-4000-8000-000000000008', 'deactivate_account', 'a0000000-0000-4000-8000-000000000003'),
  ('ad000000-0000-4000-8000-000000000002', now() - interval '8 days 5 hours',
   'a0000000-0000-4000-8000-000000000009', 'reactivate_account', 'a0000000-0000-4000-8000-000000000003'),
  ('ad000000-0000-4000-8000-000000000003', now() - interval '6 days 1 hour',
   'a0000000-0000-4000-8000-000000000008', 'deactivate_account', 'a0000000-0000-4000-8000-000000000007'),
  ('ad000000-0000-4000-8000-000000000004', now() - interval '5 days 2 hours',
   'a0000000-0000-4000-8000-000000000008', 'reactivate_account', 'a0000000-0000-4000-8000-000000000007'),
  ('ad000000-0000-4000-8000-000000000005', now() - interval '2 days 4 hours',
   'a0000000-0000-4000-8000-000000000009', 'deactivate_account', 'a0000000-0000-4000-8000-000000000005')
on conflict (id) do nothing;

-- Rosa's medicines, written through save_medicine as Rosa would.
do $$
declare
  v_rosa      uuid := 'a0000000-0000-4000-8000-000000000001';
  v_day       text := to_char(current_date, 'YYYY-MM-DD');
  v_today     timestamptz := current_date::timestamptz;
  v_metformin uuid;
  v_backdated uuid[];
  v_pred      uuid;
  v_id        uuid;
  v_horizon   int;
  v_days      int;
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_rosa, 'role', 'authenticated')::text, true);

  v_metformin := (save_medicine('{"name":"Metformin","dosage":"500 mg","form":"tablet",
    "meal_requirement":"before_meal","priority":"high","regimen":{"type":"daily","slots":[
    {"timing":{"kind":"fixed","time":"08:00"}},{"timing":{"kind":"fixed","time":"21:00"}}]}}') ->> 'medication_id')::uuid;
  v_backdated := array[
    v_metformin,
    (save_medicine('{"name":"Amlodipine","dosage":"5 mg","form":"tablet","meal_requirement":"none",
      "priority":"medium","regimen":{"type":"daily","slots":[{"timing":{"kind":"fixed","time":"09:00"}}]}}')
      ->> 'medication_id')::uuid,
    (save_medicine('{"name":"Amoxicillin","dosage":"500 mg","form":"capsule","meal_requirement":"after_meal",
      "priority":"high","regimen":{"type":"interval","intervalHours":8,"firstDoseTime":"06:00"}}')
      ->> 'medication_id')::uuid,
    (save_medicine(jsonb_build_object('name', 'Vitamin D', 'dosage', '1000 IU', 'form', 'capsule',
      'meal_requirement', 'none', 'priority', 'low', 'regimen', jsonb_build_object(
        'type', 'alternateDay', 'startDate', v_day,
        'slots', '[{"timing":{"kind":"window","window":"morning"}}]'::jsonb))) ->> 'medication_id')::uuid
  ];

  v_pred := (save_medicine(jsonb_build_object('name', 'Prednisone', 'dosage', '20 mg', 'form', 'tablet',
    'meal_requirement', 'none', 'priority', 'medium', 'regimen', jsonb_build_object(
      'type', 'tapering', 'slots', '[{"timing":{"kind":"fixed","time":"08:00"}}]'::jsonb,
      'steps', jsonb_build_array(
        jsonb_build_object('dosage', '40 mg', 'startDate', to_char(current_date - 8, 'YYYY-MM-DD'),
                           'endDate', to_char(current_date - 2, 'YYYY-MM-DD')),
        jsonb_build_object('dosage', '20 mg', 'startDate', to_char(current_date - 1, 'YYYY-MM-DD'),
                           'endDate', to_char(current_date + 5, 'YYYY-MM-DD')),
        jsonb_build_object('dosage', '10 mg', 'startDate', to_char(current_date + 6, 'YYYY-MM-DD'),
                           'endDate', to_char(current_date + 12, 'YYYY-MM-DD')))))) ->> 'medication_id')::uuid;
  perform stop_medicine(v_pred);

  perform save_medicine('{"name":"Paracetamol","dosage":"500 mg","form":"tablet","meal_requirement":"none",
    "priority":"medium","regimen":{"type":"asNeeded"}}');

  perform set_config('request.jwt.claims', '', true);

  -- As postgres: these medicines were "added 36 days ago", so five weeks of past doses
  -- exist for Record (iteration 6) and today's earlier doses too (once the scheduler runs,
  -- past-grace ones become missed). 36 is even, so the alternate-day parity is kept.
  update medications
     set regimen_effective_from = now() - interval '36 days',
         starts_on = starts_on - 36
   where id = any (v_backdated);
  update medication_regimen_versions
     set effective_from = now() - interval '36 days',
         regimen = medication_regimen_json(medication_id)
   where medication_id = any (v_backdated);
  -- Generation runs to system_timing.schedule_horizon_days (14) past p_now, so three
  -- insert-only passes from 35, 21 and 7 days ago cover every past day, then today's pass.
  select t.schedule_horizon_days into v_horizon from system_timing t where t.id;
  if v_horizon < 14 then
    raise exception 'seed: the history passes need a horizon of at least 14 days, not %', v_horizon;
  end if;
  foreach v_id in array v_backdated loop
    perform generate_dose_events(v_id, false, v_today - interval '35 days');
    perform generate_dose_events(v_id, false, v_today - interval '21 days');
    perform generate_dose_events(v_id, false, v_today - interval '7 days');
    perform generate_dose_events(v_id, true, v_today);
  end loop;
  select count(distinct (d.scheduled_for at time zone 'Asia/Manila')::date) into v_days
    from dose_events d
   where d.owner_id = v_rosa
     and (d.scheduled_for at time zone 'Asia/Manila')::date between current_date - 35 and current_date - 1;
  if v_days <> 35 then
    raise exception 'seed: expected doses on each of the past 35 days, found %', v_days;
  end if;

  -- Rosa took this morning's Metformin at 08:03.
  if now() >= v_today + interval '8 hours 3 minutes' then
    update dose_events
       set status = 'confirmed', confirmed_at = v_today + interval '8 hours 3 minutes',
           source = 'web', client_recorded_at = v_today + interval '8 hours 3 minutes'
     where medication_id = v_metformin and scheduled_for = v_today + interval '8 hours';
  end if;
end
$$;

-- ---------------------------------------------------------------------------
-- History (iteration 6): five weeks of mixed outcomes for Record, as postgres, BEFORE the
-- supply counts (record_refill sets absolute counts, so the stock triggers fired here do not
-- matter). Deterministic for a given seed day: the hash is of the medicine and the local
-- scheduled time. No pairing exists yet, so no companion notice is written.
--   h < 78  confirmed, h % 20 minutes after the scheduled time
--   h < 84  missed, then confirmed late 25 minutes after grace (both changes in the history)
--   h < 89  skipped 3 minutes after
--   h < 92  confirmed 3 minutes after, then withdrawn at +6 minutes (now not confirmed)
--   else    missed
-- ---------------------------------------------------------------------------
do $$
declare
  v_rosa uuid := 'a0000000-0000-4000-8000-000000000001';
  r      record;
begin
  for r in
    select d.id, d.scheduled_for,
           abs(hashtext(m.name || to_char(d.scheduled_for at time zone 'Asia/Manila', 'YYYY-MM-DD HH24:MI'))) % 100 as h
      from dose_events d join medications m on m.id = d.medication_id
     where d.owner_id = v_rosa and d.status = 'pending' and not m.is_as_needed
       and (d.scheduled_for at time zone 'Asia/Manila')::date between current_date - 35 and current_date - 1
  loop
    if r.h < 78 then
      update dose_events set status = 'confirmed', source = 'web',
             confirmed_at = r.scheduled_for + make_interval(mins => r.h % 20)
       where id = r.id;
    elsif r.h < 84 then
      update dose_events set status = 'missed' where id = r.id;
      update dose_events d set status = 'confirmed', confirmed_late = true, source = 'web',
             confirmed_at = grace_deadline(d) + interval '25 minutes'
       where d.id = r.id;
    elsif r.h < 89 then
      update dose_events set status = 'skipped', source = 'web',
             skipped_at = r.scheduled_for + interval '3 minutes'
       where id = r.id;
    elsif r.h < 92 then
      update dose_events set status = 'confirmed', source = 'web',
             confirmed_at = r.scheduled_for + interval '3 minutes'
       where id = r.id;
      update dose_events set status = 'pending', confirmed_at = null,
             withdrawn_at = r.scheduled_for + interval '6 minutes'
       where id = r.id;
    else
      update dose_events set status = 'missed' where id = r.id;
    end if;
  end loop;
end
$$;

-- ---------------------------------------------------------------------------
-- Supply (iteration 5), counted by Rosa AFTER the 08:03 confirmation, so Metformin
-- shows 4 left (running low at 2 a day), Amlodipine 42 (warn 5 days before), and
-- Paracetamol 20 (as needed). Amoxicillin and Vitamin D are not counted yet.
-- ---------------------------------------------------------------------------
do $$
declare
  v_rosa uuid := 'a0000000-0000-4000-8000-000000000001';
  v_amlodipine uuid;
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_rosa, 'role', 'authenticated')::text, true);
  perform record_refill((select id from medications where owner_id = v_rosa and name = 'Metformin'), 4);
  v_amlodipine := (select id from medications where owner_id = v_rosa and name = 'Amlodipine');
  perform record_refill(v_amlodipine, 42);
  perform set_supply_threshold(v_amlodipine, 5);
  perform record_refill((select id from medications where owner_id = v_rosa and name = 'Paracetamol'), 20);
  perform set_config('request.jwt.claims', '', true);
end
$$;

-- ---------------------------------------------------------------------------
-- As-needed intakes (iteration 9): Rosa took Paracetamol yesterday at 9:10 pm and today at
-- 7:40 am (Manila). Inserted as postgres with fixed ids, so they do not move the count of 20
-- and a re-run adds nothing. Today's is left out when the seed runs before 7:40 am.
-- ---------------------------------------------------------------------------
insert into as_needed_intakes (id, medication_id, owner_id, taken_at, dosage, source, client_recorded_at, created_at)
select x.id, m.id, m.owner_id, x.taken_at, m.dosage, 'mobile', x.taken_at, x.taken_at
  from medications m
 cross join lateral (values
   ('a0000000-0000-4000-8000-0000000a9001'::uuid,
    (date_trunc('day', now() at time zone 'Asia/Manila') - interval '2 hours 50 minutes') at time zone 'Asia/Manila'),
   ('a0000000-0000-4000-8000-0000000a9002'::uuid,
    (date_trunc('day', now() at time zone 'Asia/Manila') + interval '7 hours 40 minutes') at time zone 'Asia/Manila')
 ) as x (id, taken_at)
 where m.owner_id = 'a0000000-0000-4000-8000-000000000001' and m.name = 'Paracetamol'
   and x.taken_at <= now()
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- Companions (iteration 4)
--   Rosa's companion is Miguel (active for a week), and Miguel has also asked Rosa to be
--   his companion (FR-04: both roles at once). Rosa has an outstanding request to
--   0917 000 0011, a test number with no account yet. Miguel looks out for Ana, whose
--   account is deactivated, and has one "not confirmed" alert about Rosa.
-- ---------------------------------------------------------------------------
do $$
declare
  v_rosa   uuid := 'a0000000-0000-4000-8000-000000000001';
  v_miguel uuid := 'a0000000-0000-4000-8000-000000000002';
  v_ana    uuid := 'a0000000-0000-4000-8000-000000000003';
  v_pair   uuid;
  v_ana_pair uuid;
  v_dante_pair uuid;
  v_dose   uuid;
  v_grace  timestamptz;
  v_res    jsonb;
begin
  insert into pairings (primary_user_id, companion_id, invited_phone, status, invited_at,
                        responded_at, active_since)
  values (v_rosa, v_miguel, '+639170000002', 'active', now() - interval '7 days',
          now() - interval '7 days', now() - interval '7 days')
  returning id into v_pair;

  insert into pairings (primary_user_id, invited_phone, status)
  values (v_miguel, '+639170000001', 'invited'),
         (v_rosa, '+639170000011', 'invited');

  insert into pairings (primary_user_id, companion_id, invited_phone, status, invited_at,
                        responded_at, active_since)
  values (v_ana, v_miguel, '+639170000002', 'active', now() - interval '10 days',
          now() - interval '10 days', now() - interval '10 days')
  returning id into v_ana_pair;

  -- Dante (deletion due an hour ago) has Miguel as his active companion: the purge tells him.
  insert into pairings (primary_user_id, companion_id, invited_phone, status, invited_at,
                        responded_at, active_since)
  values ('a0000000-0000-4000-8000-000000000006', v_miguel, '+639170000002', 'active',
          now() - interval '60 days', now() - interval '60 days', now() - interval '60 days')
  returning id into v_dante_pair;

  insert into pairing_signals (pairing_id, primary_user_id, companion_id)
  values (v_pair, v_rosa, v_miguel), (v_ana_pair, v_ana, v_miguel),
         (v_dante_pair, 'a0000000-0000-4000-8000-000000000006', v_miguel);

  -- Ana was deactivated before the pairing existed, so the FR-06 notice is written here.
  insert into notices (recipient_id, kind, pairing_id, payload)
  values (v_miguel, 'primary_suspended', v_ana_pair,
          jsonb_build_object('primary_name', 'Ana Reyes', 'reason', 'deactivated'));

  -- One alert Miguel can see: Rosa's latest pending dose today whose grace has ended.
  select d.id, grace_deadline(d) into v_dose, v_grace
    from dose_events d
    join medications m on m.id = d.medication_id
   where d.owner_id = v_rosa and d.status = 'pending' and d.withdrawn_at is null
     and not m.is_as_needed and m.stopped_at is null
     and d.scheduled_for >= current_date::timestamptz
     and grace_deadline(d) < now()
   order by d.scheduled_for desc
   limit 1;

  if v_dose is null then
    -- Seeded before the first dose of the day passed grace: use yesterday's 21:00 Metformin.
    -- It exists in the generated history (C42); whatever the history made of it, it becomes
    -- the missed dose this alert is about.
    select d.id, grace_deadline(d) into v_dose, v_grace
      from dose_events d join medications m on m.id = d.medication_id
     where m.owner_id = v_rosa and m.name = 'Metformin'
       and d.scheduled_for = current_date::timestamptz - interval '3 hours';
    if v_dose is null then
      raise exception 'seed: yesterday''s 9:00 pm Metformin dose is missing';
    end if;
    update dose_events
       set status = 'missed', confirmed_at = null, confirmed_late = false, skipped_at = null,
           withdrawn_at = null
     where id = v_dose and (status <> 'missed' or withdrawn_at is not null);
  end if;

  update dose_events set status = 'missed' where id = v_dose and status = 'pending';
  v_res := issue_companion_alert(v_dose, 1, false, v_grace + interval '1 minute');
  if not coalesce((v_res ->> 'issued')::boolean, false) then
    raise exception 'seed: the demo alert was not issued: %', v_res;
  end if;
end
$$;
