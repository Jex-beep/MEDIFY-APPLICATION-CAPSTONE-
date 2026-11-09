-- Medify — iteration 3, migration 9: search_path hardening (review round 1)
--
-- Every SECURITY DEFINER function added or replaced in iteration 3 pins its search_path to
-- `public, pg_temp`. Naming pg_temp explicitly (last) stops a caller's temporary objects from
-- shadowing a table or function inside a function that runs with its owner's rights.
-- Applied migrations are not edited; this alters the functions in place.

alter function regenerate_dose_events(uuid, integer) set search_path = public, pg_temp;
alter function handle_new_user() set search_path = public, pg_temp;
alter function respond_to_pairing(uuid, pairing_status) set search_path = public, pg_temp;
alter function accept_pairing(uuid) set search_path = public, pg_temp;
alter function decline_pairing(uuid) set search_path = public, pg_temp;
alter function set_pairing_status(uuid, pairing_status) set search_path = public, pg_temp;
alter function mark_dispatch_received(uuid) set search_path = public, pg_temp;
alter function sync_profile_phone() set search_path = public, pg_temp;
alter function reactivate_my_account() set search_path = public, pg_temp;
alter function cancel_my_deletion() set search_path = public, pg_temp;
alter function dose_events_fill_priority() set search_path = public, pg_temp;
alter function dose_events_record_history() set search_path = public, pg_temp;
alter function increment_inventory_on_withdraw() set search_path = public, pg_temp;
alter function generate_slot_doses(medications, text, date, date, timestamptz) set search_path = public, pg_temp;
alter function generate_interval_doses(medications, text, date, date, timestamptz) set search_path = public, pg_temp;
alter function generate_dose_events(uuid, boolean, timestamptz) set search_path = public, pg_temp;
alter function top_up_my_dose_events() set search_path = public, pg_temp;
alter function top_up_all_dose_events() set search_path = public, pg_temp;
alter function write_medicine_regimen(uuid, jsonb) set search_path = public, pg_temp;
alter function record_regimen_version(uuid, timestamptz) set search_path = public, pg_temp;
alter function medicine_save_result(uuid, boolean) set search_path = public, pg_temp;
alter function save_medicine(jsonb) set search_path = public, pg_temp;
alter function preview_medicine_change(uuid, jsonb) set search_path = public, pg_temp;
alter function medicine_stop(uuid, timestamptz) set search_path = public, pg_temp;
alter function medicine_start(uuid, timestamptz) set search_path = public, pg_temp;
alter function stop_medicine(uuid) set search_path = public, pg_temp;
alter function start_medicine(uuid) set search_path = public, pg_temp;
alter function lock_dose_for_write(uuid) set search_path = public, pg_temp;
alter function assert_no_active_guard(dose_events) set search_path = public, pg_temp;
alter function confirm_dose(uuid, boolean, dose_source, timestamptz) set search_path = public, pg_temp;
alter function skip_dose(uuid) set search_path = public, pg_temp;
alter function withdraw_dose(uuid) set search_path = public, pg_temp;
