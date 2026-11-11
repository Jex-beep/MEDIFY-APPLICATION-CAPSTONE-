-- Medify — iteration 7, migration 2: My Account (plan D2, D3; C44, C47, C48)
--
-- update_my_profile (FR-03), deactivate_my_account (FR-05), request_my_deletion (FR-05, with a
-- fresh password sign-in proven from the JWT and auth.sessions, never from a client flag), and
-- the end of direct profile writes (all profile writes now go through update_my_profile).
--
-- The password itself never reaches these functions (NFR-16): GoTrue checks it at sign-in.
-- delete_my_account() stays revoked (C48); the deletion request plus the purge replace it.
--
-- Custom SQLSTATEs added here:
--   MDA03  the account's status does not allow this change (it changed meanwhile)
--   MDA04  administrator accounts cannot be deactivated or deleted here
--   MDA05  a fresh password sign-in is required

-- C47: no client writes profiles directly (checked with a grep of src/). The guard trigger stays.
drop policy if exists profiles_update_own on profiles;

-- ---------------------------------------------------------------------------
-- update_my_profile (D2)
-- ---------------------------------------------------------------------------

create or replace function update_my_profile(p_display_name text, p_email text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_name  text := btrim(coalesce(p_display_name, ''));
  v_email text := nullif(lower(btrim(coalesce(p_email, ''))), '');
  v_row   profiles;
begin
  if length(v_name) not between 1 and 80 then
    raise exception 'display name must be 1 to 80 characters' using errcode = 'MDV01';
  end if;
  if v_email is not null
     and (length(v_email) > 254 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$') then
    raise exception 'not an email address' using errcode = 'MDV01';
  end if;

  update profiles
     set display_name = v_name, email = v_email
   where id = auth.uid()
  returning * into v_row;
  if not found then
    raise exception 'account not found' using errcode = 'MDO01';
  end if;
  return jsonb_build_object('display_name', v_row.display_name, 'email', v_row.email);
end;
$$;

-- ---------------------------------------------------------------------------
-- deactivate_my_account (D3). The it-4 trigger sends the FR-06 suspension notices.
-- ---------------------------------------------------------------------------

create or replace function deactivate_my_account()
returns account_status
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_row account_status;
begin
  select * into v_row from account_status where account_id = auth.uid() for update;
  if not found then
    raise exception 'account not found' using errcode = 'MDO01';
  end if;
  if exists (select 1 from admins a where a.account_id = v_row.account_id) then
    raise exception 'administrator account' using errcode = 'MDA04';
  end if;
  if v_row.state = 'admin_deactivated' then
    raise exception 'deactivated by an administrator' using errcode = 'MDA01';
  end if;
  if v_row.state = 'deletion_requested' then
    raise exception 'deletion requested' using errcode = 'MDA03';
  end if;
  if v_row.state = 'active' then
    update account_status
       set state = 'deactivated', changed_at = now()
     where account_id = v_row.account_id
    returning * into v_row;
  end if;
  return v_row;
end;
$$;

-- ---------------------------------------------------------------------------
-- has_fresh_password_auth (D3). Internal. True only when the caller's JWT names a session of
-- theirs created within p_window AND carries a password sign-in within p_window. A refreshed
-- token keeps its old session, and an OTP sign-in has no password method, so neither passes.
-- ---------------------------------------------------------------------------

create or replace function has_fresh_password_auth(p_window interval default interval '5 minutes')
returns boolean
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_claims  jsonb := auth.jwt();
  v_session text := v_claims ->> 'session_id';
  v_amr     jsonb := v_claims -> 'amr';
begin
  if auth.uid() is null or p_window is null
     or v_session is null
     or v_session !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return false;
  end if;
  if not exists (
    select 1 from auth.sessions s
     where s.id = v_session::uuid
       and s.user_id = auth.uid()
       and s.created_at >= now() - p_window
       and (s.not_after is null or s.not_after > now())) then
    return false;
  end if;
  if v_amr is null or jsonb_typeof(v_amr) <> 'array' then
    return false;
  end if;
  return exists (
    select 1 from jsonb_array_elements(v_amr) e
     where jsonb_typeof(e) = 'object'
       and e ->> 'method' = 'password'
       and coalesce(e ->> 'timestamp', '') ~ '^[0-9]{1,12}(\.[0-9]+)?$'
       and to_timestamp((e ->> 'timestamp')::double precision) >= now() - p_window);
end;
$$;

-- ---------------------------------------------------------------------------
-- request_my_deletion (D3). FR-05: erased 30 days later unless the person signs in and cancels.
-- Signs out every device; the current access token stays valid until it expires (suspended).
-- A deactivated -> deletion_requested change sends no FR-06 notice: companions were told.
-- ---------------------------------------------------------------------------

create or replace function request_my_deletion()
returns account_status
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  c_deletion_days constant int      := 30;
  c_reauth_window constant interval := interval '5 minutes';
  v_row account_status;
begin
  if exists (select 1 from admins a where a.account_id = auth.uid()) then
    raise exception 'administrator account' using errcode = 'MDA04';
  end if;
  if not has_fresh_password_auth(c_reauth_window) then
    raise exception 'enter your password again' using errcode = 'MDA05';
  end if;

  select * into v_row from account_status where account_id = auth.uid() for update;
  if not found then
    raise exception 'account not found' using errcode = 'MDO01';
  end if;
  if v_row.state = 'admin_deactivated' then
    raise exception 'deactivated by an administrator' using errcode = 'MDA01';
  end if;
  if v_row.state in ('active', 'deactivated') then
    update account_status
       set state = 'deletion_requested',
           changed_at = now(),
           deletion_due_at = now() + make_interval(days => c_deletion_days)
     where account_id = v_row.account_id
    returning * into v_row;
  end if;

  delete from auth.sessions where user_id = v_row.account_id;
  return v_row;
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------

revoke all on function update_my_profile(text, text)        from public, anon;
revoke all on function deactivate_my_account()              from public, anon;
revoke all on function has_fresh_password_auth(interval)    from public, anon, authenticated;
revoke all on function request_my_deletion()                from public, anon;

grant execute on function update_my_profile(text, text)     to authenticated;
grant execute on function deactivate_my_account()           to authenticated;
grant execute on function request_my_deletion()             to authenticated;
