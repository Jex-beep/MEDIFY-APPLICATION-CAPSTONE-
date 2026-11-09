-- Medify - iteration 3, migration 10: search_path hardening for the copied functions
--
-- Review round 2 decision. Migration 9 pinned search_path = public, pg_temp on every SECURITY
-- DEFINER function added in iteration 3. These seven came with the copied backend and kept
-- `set search_path = public`, which still lets a caller's temporary objects be searched
-- first. Applied migrations are not edited; this alters the functions in place.

alter function decrement_inventory_on_confirm()        set search_path = public, pg_temp;
alter function decrement_inventory_on_insert_confirm() set search_path = public, pg_temp;
alter function ensure_inventory_row()                  set search_path = public, pg_temp;
alter function set_dose_event_owner()                  set search_path = public, pg_temp;
alter function save_medication(jsonb)                  set search_path = public, pg_temp;
alter function record_refill(uuid, numeric)            set search_path = public, pg_temp;
alter function delete_my_account()                     set search_path = public, pg_temp;
