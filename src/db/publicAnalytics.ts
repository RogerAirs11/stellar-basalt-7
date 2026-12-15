import type { D1Database } from '@cloudflare/workers-types';
import { error, json } from '../api/http';
import { nonnegativeInteger, record } from './readResults';

// Legacy snapshot compatibility, NOT an audience certificate. The previous
// separate restricted-cohort probe could race a source withdrawal. Keep the
// eligibility check, revision and payload on one statement snapshot. Do not
// fetch the document at all for an invalidated or oversized row.
const MAX_PAYLOAD_BYTES = 1_000_000;
export const PUBLIC_ANALYTICS_READ_SQL = `WITH gate AS MATERIALIZED (
  SELECT a.source_revision,a.source_horse_count,
    CASE WHEN s.analytics_stale<>0 THEN 'stale'
      WHEN a.key IS NULL THEN 'missing'
      WHEN s.analytics_source_revision IS NULL OR s.analytics_source_revision='' OR a.source_revision<>s.analytics_source_revision THEN 'stale'
      WHEN EXISTS(SELECT 1 FROM horses WHERE deleted_at IS NULL AND (is_active IS NULL OR is_active<>1)) THEN 'restricted'
      WHEN a.payload_json IS NULL OR length(a.payload_json)>1000000 THEN 'missing'
      ELSE 'ready' END AS gate
  FROM registry_state s LEFT JOIN analytics_snapshots a ON a.key='registry-overview'
  WHERE s.id=1
) SELECT gate.*, CASE WHEN gate.gate='ready' THEN a.payload_json ELSE NULL END AS payload_json
  FROM gate LEFT JOIN analytics_snapshots a ON a.key='registry-overview' AND gate.gate='ready'`;

export async function publicRegistryAnalytics(db: D1Database): Promise<Response> {
  const unavailable = () => error(503, 'analytics_unavailable', 'Registry analytics snapshot is unavailable; rebuild derived analytics for this database revision');
  try {
    const row = await db.prepare(PUBLIC_ANALYTICS_READ_SQL).first<Record<string,unknown>>();
    if (row?.gate === 'restricted') return error(409, 'public_snapshot_rebuild_required', 'This analytics snapshot does not have a verified public-only cohort; rebuild and verify its audience policy before publication');
    if (row?.gate === 'stale') return error(409, 'analytics_stale', 'Registry analytics are stale for the current canonical data revision; rebuild derived analytics before presenting them as current');
    if (row?.gate !== 'ready' || typeof row.payload_json !== 'string' ||
        row.payload_json.length > MAX_PAYLOAD_BYTES || new TextEncoder().encode(row.payload_json).byteLength > MAX_PAYLOAD_BYTES) return unavailable();
    const payload: unknown = JSON.parse(row.payload_json);
    const count = nonnegativeInteger(row.source_horse_count);
    if (!record(payload) || typeof row.source_revision !== 'string' || !row.source_revision ||
        payload.sourceRevision !== row.source_revision || count === undefined ||
        typeof payload.horseCount !== 'number' || payload.horseCount !== count) return unavailable();
    return json(payload);
  } catch { return unavailable(); }
}
