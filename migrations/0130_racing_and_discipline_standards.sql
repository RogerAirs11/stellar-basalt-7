-- Migration 0130: Additive racing & equestrian discipline standard columns.
-- All columns are nullable with no default side effects; existing readers and
-- writers remain 100% compatible. Never alters or deletes historical rows.

-- Horse racing meeting/track conditions & official start time
ALTER TABLE racing_races ADD COLUMN surface TEXT;
ALTER TABLE racing_races ADD COLUMN going TEXT;
ALTER TABLE racing_races ADD COLUMN start_time TEXT;

-- Horse racing runner starting gate (دپار), per-finish earnings & replay media
ALTER TABLE racing_results ADD COLUMN draw_gate INTEGER;
ALTER TABLE racing_results ADD COLUMN prize_earned NUMERIC;
ALTER TABLE racing_results ADD COLUMN media_url TEXT;

-- Structured FEI / ECAHO discipline-specific scorecard & result payload
-- (Jumping R1/jump-off faults+time & RET/EL/WD, Endurance loops & vet gates,
--  Dressage test/raw points/%, Arabian Beauty Show ECAHO 5x20 judge matrix)
ALTER TABLE competition_results ADD COLUMN discipline_details_json TEXT;
