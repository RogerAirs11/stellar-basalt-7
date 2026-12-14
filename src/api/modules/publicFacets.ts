import type { D1Database } from "@cloudflare/workers-types";
import { parsePublicFacetsRow, readPublicFacets, type PublicFacetsRow } from "../../db/publicFacets";
import { isSupabaseD1Database } from "../../db/supabaseCompat";
import { json } from "../http";

export async function registryFacets(db: D1Database): Promise<Response> {
  // Broad legacy summaries have no verified audience policy. Facets use only
  // their separately fenced public snapshot. Never rebuild it on a visitor request.
  const snapshot = await readPublicFacets(db);
  if (snapshot) return json({ ...snapshot.facets, snapshotStale: false, snapshotSource: "public-facets", audiencePolicy: "public-active-v1", facetRevision: snapshot.revision, generatedAt: snapshot.generatedAt }, {
    headers: { "cache-control": "private, no-store", vary: "Cookie", "x-registry-facet-source": "published" },
  });
  if (isSupabaseD1Database(db)) {
    try {
      const pgRow = await db.prepare(`
        SELECT f.epoch,f.revision,f.payload_json
        FROM registry_state s
        JOIN registry_public_facet_state f ON f.id=1
        WHERE s.id=1 AND s.analytics_stale=0 AND s.canonical_revision=0
          AND f.audience_policy='public-active-v1' AND f.payload_revision=f.revision
      `).first<PublicFacetsRow>();
      const pgSnapshot = await parsePublicFacetsRow(pgRow);
      if (pgSnapshot) return json({ ...pgSnapshot.facets, snapshotStale: false, snapshotSource: "public-facets", audiencePolicy: "public-active-v1", facetRevision: pgSnapshot.revision, generatedAt: pgSnapshot.generatedAt }, {
        headers: { "cache-control": "private, no-store", vary: "Cookie", "x-registry-facet-source": "published-pg" },
      });
    } catch (error) {
      if (!/relation\s+"?registry_(?:public_facet_state|state)"?\s+does not exist/i.test(String(error))) throw error;
    }
  }
  return json({ error: { code: "public_facets_unavailable", message: "Registry filter options are temporarily unavailable; exact-field search is still available." } }, {
    status: 503,
    headers: { "cache-control": "private, no-store", "retry-after": "120", vary: "Cookie", "x-registry-facet-source": "unavailable" },
  });
}
