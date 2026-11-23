-- Medify — iteration 16, migration 3: the purge date on the reactivation prompt (plan D9; FR-05a)
--
-- A person who signs in to a deactivated account is asked whether to reactivate it. The prompt
-- now states the day after which the account may be permanently deleted. It must never be a
-- later day than the purge allows, and it must agree with the 30-day warning text:
--   * a warning for this same deactivation was accepted: the day that text stated (keep_until);
--   * otherwise the day a warning claimed now would state (claim_purge_warning, it-12 D4): the
--     account's local day of the later of "deactivated_at + deactivated_purge_months" and
--     "now + purge_warning_days". The real purge is later still: it waits for an accepted
--     warning and then purge_warning_days more.
-- Null whenever the one-year purge cannot happen: not 'deactivated' (an administrator's
-- deactivation is never purged by this rule), an administrator, or no number to warn.
-- claim_purge_warning is not changed; this repeats its date rule in one place for reading.

create or replace function deactivated_keep_until(p_account uuid, p_now timestamptz)
returns date
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_row   account_status;
  v_phone text;
  v_tz    text;
  v_warn  account_purge_warnings;
begin
  select * into v_row from account_status where account_id = p_account;
  if not found or v_row.state <> 'deactivated' or v_row.deactivated_at is null then
    return null;
  end if;
  if exists (select 1 from admins a where a.account_id = p_account) then
    return null;
  end if;

  select nullif(btrim(coalesce(p.contact_number, '')), ''), p.timezone
    into v_phone, v_tz
    from profiles p where p.id = p_account;
  if v_phone is null then
    return null;
  end if;

  select * into v_warn from account_purge_warnings w
   where w.account_id = p_account and w.deactivated_at = v_row.deactivated_at and w.sent_at is not null;
  if found then
    return v_warn.keep_until;
  end if;

  if v_tz is null or not exists (select 1 from pg_timezone_names where name = v_tz) then
    v_tz := 'Asia/Manila';
  end if;
  return (greatest(v_row.deactivated_at + deactivated_purge_after(), p_now + purge_warning_lead())
          at time zone v_tz)::date;
end;
$$;

revoke all on function deactivated_keep_until(uuid, timestamptz) from public, anon, authenticated, service_role;

-- The signed-in account's own date, for the reactivation prompt. Null when there is none.
create or replace function my_deactivated_keep_until()
returns date
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select deactivated_keep_until(auth.uid(), now()) where auth.uid() is not null;
$$;

revoke all on function my_deactivated_keep_until() from public, anon;
grant execute on function my_deactivated_keep_until() to authenticated;
