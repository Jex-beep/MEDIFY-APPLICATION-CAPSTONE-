-- Medify — iteration 16, migration 1: retention of text-message records (plan D4)
--
-- RA 10173 s. 11 (p. 122): personal information is kept only as long as necessary. A finished
-- text (accepted, not accepted, failed, cancelled) is needed for two things: the follow-up
-- check (a late confirmation's text goes only if the alert text was accepted; a confirmation
-- can reach the server up to offline_max_age_hours late, at most 14 days) and the NFR-06 /
-- NFR-09 timing evidence. After sms_ledger_days (default 90, never under 30) it is deleted.
-- A queued or sending text is never deleted here: it is still work for the dispatcher, which
-- cancels it at hand-off if it must no longer go.

alter table system_timing
  add column sms_ledger_days smallint not null default 90
    check (sms_ledger_days between 30 and 730);

comment on column system_timing.sms_ledger_days is
  'Days a finished text-message record is kept before purge_old_sms_messages deletes it (plan it-16 D4).';

create index sms_messages_finished_idx on sms_messages (created_at)
  where status in ('accepted', 'not_accepted', 'failed', 'cancelled');

-- Deletes at most p_limit finished texts older than the setting, oldest first. Returns how
-- many. Called hourly by the scheduled server; a future p_now is clamped to now().
create or replace function purge_old_sms_messages(
  p_now   timestamptz default now(),
  p_limit int         default 1000
)
returns int
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_now    timestamptz := least(coalesce(p_now, now()), now());
  v_before timestamptz;
  n        int;
begin
  if p_limit is null or p_limit < 1 or p_limit > 5000 then
    raise exception 'limit must be 1 to 5000' using errcode = 'MDV01';
  end if;
  select v_now - make_interval(days => t.sms_ledger_days) into v_before from system_timing t where t.id;

  delete from sms_messages m
   where m.id in (
     select s.id from sms_messages s
      where s.status in ('accepted', 'not_accepted', 'failed', 'cancelled')
        and s.created_at < v_before
      order by s.created_at, s.id
      limit p_limit
        for update skip locked);
  get diagnostics n = row_count;
  return n;
end;
$$;

revoke all on function purge_old_sms_messages(timestamptz, int) from public, anon, authenticated;
grant execute on function purge_old_sms_messages(timestamptz, int) to service_role;
