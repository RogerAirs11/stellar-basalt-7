import type { D1Database } from "@cloudflare/workers-types";
import { isSupabaseD1Database } from "./supabaseCompat";

export const PUBLIC_FACET_READ_SQL = `SELECT epoch,revision,payload_json FROM registry_public_facet_state
WHERE id=1 AND audience_policy='public-active-v1' AND payload_revision=revision`;
const missingUntil = new WeakMap<D1Database, number>();
const limits: Record<string, number> = { breeds: 40, sexes: 20, places: 40, colors: 40, mainStrains: 40, importedFrom: 40, decades: 80, lifecycle: 2, flags: 4 };
type FacetRow = { value: string | number; count: number };
export type PublicFacets = { facets: Record<string, FacetRow[]>; revision: number; generatedAt: string; publicHorseCount: number };
function integer(n: unknown): n is number { return typeof n === "number" && Number.isSafeInteger(n) && n >= 0; }
function object(value: unknown): value is Record<string, unknown> { return Boolean(value) && typeof value === "object" && !Array.isArray(value); }

export type PublicFacetsRow = { epoch: string; revision: number; payload_json: string };

const canonicalKeys = [...Object.keys(limits), 'count', 'value', 'facets', 'publicHorseCount'].sort();

export async function parsePublicFacetsRow(row: PublicFacetsRow | null | undefined): Promise<PublicFacets | null> {
  if (!row || !integer(row.revision) || typeof row.epoch !== "string" || !/^[a-f0-9]{32}$/.test(row.epoch)
      || typeof row.payload_json !== "string" || row.payload_json.length > 1_000_000) return null;
  let p: Record<string, unknown>;
  try { const parsed: unknown = JSON.parse(row.payload_json); if (!object(parsed)) return null; p = parsed; } catch { return null; }
  if (p.kind !== "registry-public-facets" || p.audiencePolicy !== "public-active-v1" || p.schemaVersion !== "1.0.0"
      || p.algorithmVersion !== "1.0.0" || p.epoch !== row.epoch || p.revision !== row.revision
      || !integer(p.publicHorseCount) || typeof p.generatedAt !== "string" || !Number.isFinite(Date.parse(p.generatedAt))
      || typeof p.contentSha256 !== "string" || !/^[a-f0-9]{64}$/.test(p.contentSha256)
      || typeof p.publicProjectionSha256 !== "string" || !/^[a-f0-9]{64}$/.test(p.publicProjectionSha256)
      || !object(p.facets) || Object.keys(p.facets).length !== Object.keys(limits).length) return null;
  const safe: Record<string, FacetRow[]> = {};
  for (const [key, limit] of Object.entries(limits)) {
    const values = p.facets[key];
    if (!Array.isArray(values) || values.length > limit) return null;
    const seen = new Set<string | number>();
    safe[key] = [];
    for (const item of values) {
      if (!object(item) || !integer(item.count) || item.count > p.publicHorseCount
          || (key === "decades" ? !integer(item.value) || item.value < 1500 || item.value > 2200 || item.value % 10 !== 0 : typeof item.value !== "string")
          || seen.has(item.value as string | number)) return null;
      seen.add(item.value as string | number);
      // Reconstruct rather than returning arbitrary envelope/row properties.
      safe[key].push({ value: item.value as string | number, count: item.count });
    }
  }
  if (safe.lifecycle.some(x => x.value !== "active" && x.value !== "deceased")
      || safe.lifecycle.reduce((sum, x) => sum + x.count, 0) !== p.publicHorseCount
      || safe.flags.length !== 4 || safe.flags.some(x => !["imported", "sport", "stallion", "sport_card"].includes(String(x.value)))) return null;
  // Match prepare_public_facets.canonical_json on the validated projection:
  // sorted ASCII field names, UTF-8 labels, safe integers, stable array order.
  // This detects corruption, not a malicious publisher; the publication and
  // audience fences remain mandatory. No additional database reads.
  const content = JSON.stringify({ facets: safe, publicHorseCount: p.publicHorseCount }, canonicalKeys);
  const bytes = new TextEncoder().encode(content);
  if (bytes.byteLength > 1_000_000) return null;
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  const hex = Array.from(digest, n => n.toString(16).padStart(2, '0')).join('');
  if (hex !== p.contentSha256) return null;
  return { facets: safe, revision: row.revision, generatedAt: p.generatedAt, publicHorseCount: p.publicHorseCount };
}

/** One current PK row, never a TTL-cached body. Trigger revision invalidation
 * revokes previously published content in the same horse mutation transaction.
 * Only the separate, policy-stamped envelope can be consumed, never old broad
 * runtime summaries or uninstalled preparation artifacts. No global freshness
 * or search-ready flag is inferred from this facet-only read model. */
export async function readPublicFacets(db: D1Database): Promise<PublicFacets | null> {
  if (isSupabaseD1Database(db) || (missingUntil.get(db) ?? 0) > Date.now()) return null;
  let row: PublicFacetsRow | null;
  try {
    row = await db.prepare(PUBLIC_FACET_READ_SQL).first();
  } catch (error) {
    if (/(?:no such table:\s*(?:main\.)?registry_public_facet_state\b|relation\s+"?registry_public_facet_state"?\s+does not exist)/i.test(String(error))) {
      missingUntil.set(db, Date.now() + 300_000);
      return null;
    }
    throw error;
  }
  return parsePublicFacetsRow(row);
}
