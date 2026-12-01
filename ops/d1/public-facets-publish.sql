-- Bind envelope, revision, policy, epoch, revision, then exact sqlite_master SQL
-- for insert/delete/update triggers (validated against the checked-in installer).
-- Zero changes is a stale/ABA/schema-drift candidate: STOP, never force/REPLACE.
UPDATE registry_public_facet_state
SET payload_json=?,payload_revision=?,audience_policy=?
WHERE id=1 AND epoch=? AND revision=?
  AND EXISTS(SELECT 1 FROM sqlite_master WHERE type='trigger' AND name='public_facets_insert' AND sql=?)
  AND EXISTS(SELECT 1 FROM sqlite_master WHERE type='trigger' AND name='public_facets_delete' AND sql=?)
  AND EXISTS(SELECT 1 FROM sqlite_master WHERE type='trigger' AND name='public_facets_update' AND sql=?);
