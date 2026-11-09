-- Medify — iteration 3, migration 2: account status (plan D3; FR-01, FR-05)
--
-- Fixes C10 (alerts continued for suspended accounts — the view change is in
-- migration 7) and C11 (handle_new_user used email, and took contact_number
-- from unverified sign-up metadata).
--
-- Custom SQLSTATEs added here:
--   MDA01  the account was deactivated by an administrator

create type account_state as enum (
  'active',
  'deactivated',
  'deletion_requested',
  'admin_deactivated'
);

create table account_status (
  account_id      uuid          primary key references profiles (id) on delete cascade,
  state           account_state not null default 'active',
  changed_at      timestamptz   not null default now(),
  -- FR-05: a deletion request runs for 30 days before the account is erased.
  deletion_due_at timestamptz,
  constraint account_status_deletion_ck
    check ((state = 'deletion_requested') = (deletion_due_at is not null))
);

comment on table account_status is
  'FR-05. Prompts and companion alerts run only while state = active.';

insert into account_status (account_id)
select id from profiles
on conflict (account_id) do nothing;

alter table account_status enable row level security;
revoke all on account_status from anon;

create policy account_status_select_own on account_status
  for select to authenticated
  using (account_id = auth.uid());

-- ---------------------------------------------------------------------------
-- Provisioning from the verified phone number (C11)
-- ---------------------------------------------------------------------------

create or replace function handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text := btrim(left(btrim(coalesce(new.raw_user_meta_data ->> 'display_name', '')), 80));
  v_tz   text := btrim(coalesce(new.raw_user_meta_data ->> 'timezone', ''));
begin
  if v_name = '' then
    v_name := 'Medify user';
  end if;
  if not exists (select 1 from pg_timezone_names where name = v_tz) then
    v_tz := 'Asia/Manila';
  end if;

  insert into public.profiles (id, display_name, contact_number, timezone)
  values (new.id, v_name, nullif(btrim(coalesce(new.phone, '')), ''), v_tz)
  on conflict (id) do nothing;

  insert into public.account_status (account_id)
  values (new.id)
  on conflict (account_id) do nothing;

  return new;
end;
$$;

-- contact_number follows the phone number the auth service has verified.
create or replace function sync_profile_phone()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.profiles
     set contact_number = nullif(btrim(coalesce(new.phone, '')), '')
   where id = new.id
     and contact_number is distinct from nullif(btrim(coalesce(new.phone, '')), '');
  return new;
end;
$$;

create trigger on_auth_user_phone_changed
  after update of phone on auth.users
  for each row execute function sync_profile_phone();

-- ---------------------------------------------------------------------------
-- Leaving a suspended state (the prompts in mockups 145 / 169)
-- ---------------------------------------------------------------------------

create or replace function reactivate_my_account()
returns account_status
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row account_status;
begin
  select * into v_row from account_status where account_id = auth.uid() for update;
  if not found then
    raise exception 'account not found' using errcode = 'MDO01';
  end if;
  if v_row.state = 'admin_deactivated' then
    raise exception 'deactivated by an administrator' using errcode = 'MDA01';
  end if;
  if v_row.state = 'deactivated' then
    update account_status
       set state = 'active', changed_at = now()
     where account_id = v_row.account_id
    returning * into v_row;
  end if;
  return v_row;
end;
$$;

create or replace function cancel_my_deletion()
returns account_status
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row account_status;
begin
  select * into v_row from account_status where account_id = auth.uid() for update;
  if not found then
    raise exception 'account not found' using errcode = 'MDO01';
  end if;
  if v_row.state = 'admin_deactivated' then
    raise exception 'deactivated by an administrator' using errcode = 'MDA01';
  end if;
  if v_row.state = 'deletion_requested' then
    update account_status
       set state = 'active', changed_at = now(), deletion_due_at = null
     where account_id = v_row.account_id
    returning * into v_row;
  end if;
  return v_row;
end;
$$;

revoke all on function sync_profile_phone()    from public, anon, authenticated;
revoke all on function reactivate_my_account() from public, anon;
revoke all on function cancel_my_deletion()    from public, anon;
grant execute on function reactivate_my_account() to authenticated;
grant execute on function cancel_my_deletion()    to authenticated;
