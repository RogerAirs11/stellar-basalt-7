import type { D1Database } from "@cloudflare/workers-types";
import type { PlatformSourceProvenance, PlatformStats } from "../contracts/platform";

export const PUBLIC_META_READ_SQL = `SELECT epoch,revision,payload_json FROM registry_public_meta_state
WHERE id=1 AND audience_policy='public-active-v1' AND payload_revision=revision AND length(payload_json)<=100000`;

const missingUntil = new WeakMap<D1Database, number>();

export type PublicMetaSnapshot = {
  stats: PlatformStats;
  source: PlatformSourceProvenance | null;
  revision: number;
  generatedAt: string;
};

function integer(n: unknown): n is number {
  return typeof n === "number" && Number.isSafeInteger(n) && n >= 0;
}

function object(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

/** One current PK row, never a TTL-cached body. Trigger revision invalidation
 * revokes previously published metadata inside the mutating SQL transaction.
 * Falls back cleanly to live public SQL if absent, stale, or mismatched. */
export async function readPublicMeta(db: D1Database): Promise<PublicMetaSnapshot | null> {
  if ((missingUntil.get(db) ?? 0) > Date.now()) return null;
  let row: { epoch: string; revision: number; payload_json: string } | null;
  try {
    row = await db.prepare(PUBLIC_META_READ_SQL).first();
  } catch (error) {
    if (/(?:no such table:\s*(?:main\.)?registry_public_meta_state\b|relation\s+"?registry_public_meta_state"?\s+does not exist)/i.test(String(error))) {
      missingUntil.set(db, Date.now() + 300_000);
      return null;
    }
    throw error;
  }
  if (!row || !integer(row.revision) || typeof row.epoch !== "string" || !/^[a-f0-9]{32}$/.test(row.epoch)
      || typeof row.payload_json !== "string" || row.payload_json.length > 100_000 || new TextEncoder().encode(row.payload_json).byteLength > 100_000) return null;
  let p: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(row.payload_json);
    if (!object(parsed)) return null;
    p = parsed;
  } catch {
    return null;
  }
  if (p.kind !== "registry-public-meta" || p.audiencePolicy !== "public-active-v1"
      || p.schemaVersion !== "1.0.0" || p.algorithmVersion !== "1.0.0"
      || p.epoch !== row.epoch || p.revision !== row.revision
      || typeof p.generatedAt !== "string" || !Number.isFinite(Date.parse(p.generatedAt))
      || !object(p.stats)) {
    return null;
  }
  const s = p.stats;
  const keys: Array<keyof PlatformStats> = [
    "horses", "people", "ownerLinks", "breederLinks", "importerLinks",
    "passportReceiverLinks", "horsesWithBothParents", "horsesWithDnaData", "openQualityIssues",
  ];
  for (const key of keys) {
    if (!integer(s[key])) return null;
  }
  const stats: PlatformStats = {
    horses: s.horses as number,
    people: s.people as number,
    ownerLinks: s.ownerLinks as number,
    breederLinks: s.breederLinks as number,
    importerLinks: s.importerLinks as number,
    passportReceiverLinks: s.passportReceiverLinks as number,
    horsesWithBothParents: s.horsesWithBothParents as number,
    horsesWithDnaData: s.horsesWithDnaData as number,
    openQualityIssues: s.openQualityIssues as number,
  };
  if (stats.horsesWithBothParents > stats.horses || stats.horsesWithDnaData > stats.horses) return null;
  let source: PlatformSourceProvenance | null = null;
  if (p.source !== null && p.source !== undefined) {
    if (!object(p.source) || typeof p.source.filename !== "string" || !p.source.filename
        || typeof p.source.sheet !== "string" || !p.source.sheet
        || !integer(p.source.rowCount) || typeof p.source.sha256 !== "string" || !p.source.sha256
        || (p.source.completedAt !== null && typeof p.source.completedAt !== "string")
        || (p.source.status !== "running" && p.source.status !== "complete" && p.source.status !== "failed")) {
      return null;
    }
    source = {
      filename: p.source.filename,
      sheet: p.source.sheet,
      rowCount: p.source.rowCount,
      sha256: p.source.sha256,
      completedAt: p.source.completedAt,
      status: p.source.status,
    };
  }
  return { stats, source, revision: row.revision, generatedAt: p.generatedAt };
}
