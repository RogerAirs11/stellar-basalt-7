-- Bind payload_json, payload_revision, audience_policy, epoch, revision,
-- and exact sqlite_master trigger count check.
-- Zero changes means stale/ABA/schema-drift: STOP, never force/REPLACE.
UPDATE registry_public_meta_state
SET payload_json=?,payload_revision=?,audience_policy=?
WHERE id=1 AND epoch=? AND revision=?
  AND (SELECT COUNT(*) FROM sqlite_master WHERE type='trigger' AND name LIKE 'public_meta_%') = 15;
