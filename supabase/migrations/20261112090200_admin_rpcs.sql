-- Medify — iteration 7, migration 3: administrator RPCs (plan D6; C50, C51; FR-05b, FR-05c, NFR-17)
--
-- Every client RPC here starts with an is_admin(auth.uid()) check (42501 otherwise). Admins see
-- a name, a masked number, the state and two dates: never a full number, an email, a timezone
-- or any medication, dose, supply or pairing data. Admin accounts are not listed and cannot be
-- changed here (MDA06). Deactivation also bans the account in GoTrue and ends its sessions
-- (C50), so it no longer relies on the client signing itself out.
--
-- Custom SQLSTATEs added here:
--   MDA06  the target is the caller or another administrator

-- ---------------------------------------------------------------------------
-- Internal helpers
-- ---------------------------------------------------------------------------

create or replace function is_admin(p_account uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select p_account is not null
     and exists (select 1 from admins a where a.account_id = p_account)
     and is_account_active(p_account);
$$;

-- '+639170000134' / '639170000134' / '09170000134' -> '0917 *** 0134'; null otherwise.
create or replace function mask_ph_phone(p text)
returns text
language sql
immutable
security definer
set search_path = public, pg_temp
as $$
  select case when e164 is null then null
              else '0' || substr(e164, 4, 3) || ' *** ' || substr(e164, 10, 4) end
    from (select normalize_ph_mobile(p) as e164) n;
$$;

create or replace function admin_require()
returns text
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_tz text;
begin
  if not is_admin(auth.uid()) then
    raise exception 'administrators only' using errcode = '42501';
  end if;
  select coalesce(p.timezone, 'Asia/Manila') into v_tz from profiles p where p.id = auth.uid();
  return coalesce(v_tz, 'Asia/Manila');
end;
$$;

-- One list row, with dates in the admin's timezone. The exact key set is checked by A6.
create or replace function admin_account_json(p_account uuid, p_tz text)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
           'id',              p.id,
           'display_name',    p.display_name,
           'phone_masked',    mask_ph_phone(p.contact_number),
           'state',           s.state,
           'registered_on',   to_char(p.created_at at time zone p_tz, 'YYYY-MM-DD'),
           'deletion_due_on', to_char(s.deletion_due_at at time zone p_tz, 'YYYY-MM-DD'))
    from profiles p join account_status s on s.account_id = p.id
   where p.id = p_account;
$$;

-- ---------------------------------------------------------------------------
-- admin_list_accounts (166)
-- ---------------------------------------------------------------------------

create or replace function admin_list_accounts(
  p_search          text,
  p_state           text,
  p_registered_from date,
  p_limit           int,
  p_offset          int
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_tz     text := admin_require();
  v_search text := nullif(btrim(coalesce(p_search, '')), '');
  v_like   text;
begin
  if (p_state is not null
        and p_state not in ('active', 'deactivated', 'deletion_requested', 'admin_deactivated'))
     or p_limit is null or p_limit < 1 or p_limit > 100
     or p_offset is null or p_offset < 0 or p_offset > 10000
     or length(v_search) > 60 then
    raise exception 'invalid account query' using errcode = 'MDV01';
  end if;
  -- The search is literal: \ % and _ are escaped before the ilike (it-6 pattern).
  v_like := '%' || replace(replace(replace(v_search, '\', '\\'), '%', '\%'), '_', '\_') || '%';

  return (
    with f as (
      select p.id, p.created_at
        from profiles p join account_status s on s.account_id = p.id
       where not exists (select 1 from admins a where a.account_id = p.id)
         and (p_state is null or s.state::text = p_state)
         and (p_registered_from is null or (p.created_at at time zone v_tz)::date >= p_registered_from)
         and (v_search is null or p.display_name ilike v_like escape '\')
    ),
    page as (
      select f.id, row_number() over (order by f.created_at desc, f.id) as rn from f
    )
    select jsonb_build_object(
      'total', (select count(*) from f),
      'rows', coalesce((
        select jsonb_agg(admin_account_json(pg.id, v_tz) order by pg.rn)
          from page pg
         where pg.rn > p_offset and pg.rn <= p_offset + p_limit), '[]'::jsonb))
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- admin_set_account_state (C51). One transaction: state, ban, sessions and the audit row.
-- The it-4 trigger sends the FR-06 notices.
-- ---------------------------------------------------------------------------

create or replace function admin_set_account_state(p_account uuid, p_action text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_tz  text := admin_require();
  v_me  uuid := auth.uid();
  v_row account_status;
begin
  if p_action is null or p_action not in ('deactivate', 'reactivate') or p_account is null then
    raise exception 'invalid action' using errcode = 'MDV01';
  end if;
  if p_account = v_me or exists (select 1 from admins a where a.account_id = p_account) then
    raise exception 'not allowed on an administrator account' using errcode = 'MDA06';
  end if;

  select * into v_row from account_status where account_id = p_account for update;
  if not found then
    raise exception 'account not found' using errcode = 'MDO01';
  end if;

  if p_action = 'deactivate' then
    if v_row.state not in ('active', 'deactivated') then
      raise exception 'status changed' using errcode = 'MDA03';
    end if;
    update account_status set state = 'admin_deactivated', changed_at = now()
     where account_id = p_account;
    -- GoTrue refuses sign-in and refresh with user_banned. Not 'infinity': GoTrue may not parse it.
    update auth.users set banned_until = now() + interval '100 years' where id = p_account;
    delete from auth.sessions where user_id = p_account;
    insert into admin_audit_log (admin_id, action, account_id)
    values (v_me, 'deactivate_account', p_account);
  else
    if v_row.state <> 'admin_deactivated' then
      raise exception 'status changed' using errcode = 'MDA03';
    end if;
    update account_status set state = 'active', changed_at = now()
     where account_id = p_account;
    update auth.users set banned_until = null where id = p_account;
    insert into admin_audit_log (admin_id, action, account_id)
    values (v_me, 'reactivate_account', p_account);
  end if;

  return admin_account_json(p_account, v_tz);
end;
$$;

-- ---------------------------------------------------------------------------
-- admin_audit_log (167). Shares its name with the table; PostgREST calls the function.
-- ---------------------------------------------------------------------------

create or replace function admin_audit_log(
  p_from     date,
  p_to       date,
  p_admin_id uuid,
  p_action   text,
  p_limit    int,
  p_offset   int
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_tz text := admin_require();
begin
  perform record_check_range(p_from, p_to);
  if (p_action is not null and p_action not in ('deactivate_account', 'reactivate_account'))
     or p_limit is null or p_limit < 1 or p_limit > 100
     or p_offset is null or p_offset < 0 or p_offset > 10000 then
    raise exception 'invalid audit query' using errcode = 'MDV01';
  end if;

  return (
    with f as (
      select l.* from admin_audit_log l
       where (l.created_at at time zone v_tz)::date between p_from and p_to
         and (p_admin_id is null or l.admin_id = p_admin_id)
         and (p_action is null or l.action::text = p_action)
    ),
    page as (
      select f.*, row_number() over (order by f.created_at desc, f.id) as rn from f
    )
    select jsonb_build_object(
      'total', (select count(*) from f),
      'rows', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'id',           pg.id,
                 'at_local',     to_char(pg.created_at at time zone v_tz, 'YYYY-MM-DD"T"HH24:MI'),
                 'admin_id',     pg.admin_id,
                 'admin_name',   ad.display_name,
                 'action',       pg.action,
                 'account_name', ac.display_name) order by pg.rn)
          from page pg
          left join profiles ad on ad.id = pg.admin_id
          left join profiles ac on ac.id = pg.account_id
         where pg.rn > p_offset and pg.rn <= p_offset + p_limit), '[]'::jsonb),
      'admins', coalesce((
        select jsonb_agg(jsonb_build_object('id', a.account_id, 'name', p.display_name)
                         order by p.display_name, a.account_id)
          from admins a join profiles p on p.id = a.account_id), '[]'::jsonb))
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------

revoke all on function is_admin(uuid)                    from public, anon, authenticated;
revoke all on function mask_ph_phone(text)               from public, anon, authenticated;
revoke all on function admin_require()                   from public, anon, authenticated;
revoke all on function admin_account_json(uuid, text)    from public, anon, authenticated;
revoke all on function admin_list_accounts(text, text, date, int, int)        from public, anon;
revoke all on function admin_set_account_state(uuid, text)                     from public, anon;
revoke all on function admin_audit_log(date, date, uuid, text, int, int)       from public, anon;

grant execute on function admin_list_accounts(text, text, date, int, int)      to authenticated;
grant execute on function admin_set_account_state(uuid, text)                  to authenticated;
grant execute on function admin_audit_log(date, date, uuid, text, int, int)    to authenticated;
