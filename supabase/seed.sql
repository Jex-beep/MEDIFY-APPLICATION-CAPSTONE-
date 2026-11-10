-- Medify — local demo data (plan D15)
--
-- Runs on `npx supabase db reset`, and again at any time with `npm run db:seed`.
-- Re-runnable: it deletes and recreates fixed-id demo users, and everything
-- they own goes with them by cascade. Local development only.
--
-- Every demo account signs in with its mobile number and the password
-- "medify-demo" (docs/dev/local-backend.md):
--   0917 000 0001  Rosa Dela Cruz  active, with medicines and supply counts
--   0917 000 0002  Miguel Santos   active
--   0917 000 0003  Ana Reyes       deactivated          (Reactivate prompt)
--   0917 000 0004  Ben Cruz        deletion requested   (Cancel deletion prompt)
--   0917 000 0005  Carla Lim       deactivated by an administrator
--   Companions: Rosa <-> Miguel, Miguel -> Rosa (request), Rosa -> 0917 000 0011 (request),
--   Ana -> Miguel; see the last section.

set timezone to 'Asia/Manila';

delete from auth.users
 where id in ('a0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000002',
              'a0000000-0000-4000-8000-000000000003', 'a0000000-0000-4000-8000-000000000004',
              'a0000000-0000-4000-8000-000000000005')
    or phone in ('639170000001', '639170000002', '639170000003', '639170000004', '639170000005');

-- Phone users, as GoTrue stores them: phone without "+", confirmed, bcrypt
-- password, and empty-string token columns (NULL makes sign-in fail with 500).
with demo (id, phone, name) as (values
  ('a0000000-0000-4000-8000-000000000001'::uuid, '639170000001', 'Rosa Dela Cruz'),
  ('a0000000-0000-4000-8000-000000000002'::uuid, '639170000002', 'Miguel Santos'),
  ('a0000000-0000-4000-8000-000000000003'::uuid, '639170000003', 'Ana Reyes'),
  ('a0000000-0000-4000-8000-000000000004'::uuid, '639170000004', 'Ben Cruz'),
  ('a0000000-0000-4000-8000-000000000005'::uuid, '639170000005', 'Carla Lim')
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
               'a0000000-0000-4000-8000-000000000005');

update account_status set state = 'deactivated', changed_at = now()
 where account_id = 'a0000000-0000-4000-8000-000000000003';
update account_status set state = 'deletion_requested', changed_at = now(),
       deletion_due_at = now() + interval '20 days'
 where account_id = 'a0000000-0000-4000-8000-000000000004';
update account_status set state = 'admin_deactivated', changed_at = now()
 where account_id = 'a0000000-0000-4000-8000-000000000005';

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

  -- As postgres: these medicines were "added a month ago", so today's earlier
  -- doses exist (and, once the scheduler runs, past-grace ones become missed).
  -- 30 days keeps the alternate-day parity.
  update medications
     set regimen_effective_from = now() - interval '30 days',
         starts_on = starts_on - 30
   where id = any (v_backdated);
  update medication_regimen_versions
     set effective_from = now() - interval '30 days',
         regimen = medication_regimen_json(medication_id)
   where medication_id = any (v_backdated);
  foreach v_id in array v_backdated loop
    perform generate_dose_events(v_id, true, v_today);
  end loop;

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

  insert into pairing_signals (pairing_id, primary_user_id, companion_id)
  values (v_pair, v_rosa, v_miguel), (v_ana_pair, v_ana, v_miguel);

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
    insert into dose_events (medication_id, owner_id, scheduled_for, schedule_kind)
    select m.id, v_rosa, current_date::timestamptz - interval '3 hours', 'clock'
      from medications m where m.owner_id = v_rosa and m.name = 'Metformin'
    on conflict (medication_id, scheduled_for) do nothing;
    select d.id, grace_deadline(d) into v_dose, v_grace
      from dose_events d join medications m on m.id = d.medication_id
     where m.owner_id = v_rosa and m.name = 'Metformin'
       and d.scheduled_for = current_date::timestamptz - interval '3 hours';
  end if;

  update dose_events set status = 'missed' where id = v_dose and status = 'pending';
  v_res := issue_companion_alert(v_dose, 1, false, v_grace + interval '1 minute');
  if not coalesce((v_res ->> 'issued')::boolean, false) then
    raise exception 'seed: the demo alert was not issued: %', v_res;
  end if;
end
$$;
