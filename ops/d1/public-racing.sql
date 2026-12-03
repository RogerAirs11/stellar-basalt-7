-- Optional SQLite/D1-only 1-row trigger-fenced counter for racing_races.
-- Eliminates full 12,950-row COUNT(*) scans on unfiltered /api/racing/races.
CREATE TABLE IF NOT EXISTS registry_public_racing_state (
  id INTEGER PRIMARY KEY CHECK(id=1),
  total_races INTEGER NOT NULL CHECK(typeof(total_races)='integer' AND total_races >= 0),
  updated_at TEXT NOT NULL
);
INSERT INTO registry_public_racing_state(id,total_races,updated_at)
SELECT 1,(SELECT COUNT(*) FROM racing_races),CURRENT_TIMESTAMP
WHERE NOT EXISTS(SELECT 1 FROM registry_public_racing_state WHERE id=1);

CREATE TRIGGER IF NOT EXISTS public_racing_races_insert AFTER INSERT ON racing_races BEGIN
  UPDATE registry_public_racing_state
  SET total_races=total_races+1, updated_at=CURRENT_TIMESTAMP
  WHERE id=1;
END;
CREATE TRIGGER IF NOT EXISTS public_racing_races_delete AFTER DELETE ON racing_races BEGIN
  UPDATE registry_public_racing_state
  SET total_races=CASE WHEN total_races>0 THEN total_races-1 ELSE 0 END, updated_at=CURRENT_TIMESTAMP
  WHERE id=1;
END;
