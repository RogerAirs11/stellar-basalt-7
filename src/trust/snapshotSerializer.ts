import type { D1Database } from "@cloudflare/workers-types";
import { stableStringify } from "./stableJson";
import { HttpError } from '../api/http';
import type { AttestableRecordKind } from "./attestations";

/**
 * R98-N05: canonical, versioned attestation evidence snapshots.
 *
 * The server reads the ACTUAL target and evidence rows through a fixed
 * per-record-kind allowlist, serializes them deterministically (sorted keys —
 * engine JSON key order can never leak into a frozen document) and binds the
 * issuance to those exact observed values: the INSERT..SELECT in
 * attestationStore re-verifies every allowlisted column at commit time, so a
 * source row that changed between read and insert refuses the issuance
 * instead of certifying a mixture. A caller-supplied source_version or hash
 * never participates — the stored marker is always server-derived.
 *
 * canonical_json is PRIVATE (authorized review only). Public verification
 * exposes the content digest and per-row version markers, never the bytes
 * and never private free-text (notes are excluded from every allowlist:
 * hashing private text is not anonymization).
 */

export const ATTESTATION_SNAPSHOT_SCHEMA_VERSION = 1;
const SNAPSHOT_MAX_BYTES = 128 * 1024;
function fitsSnapshot(text: string): boolean {
  return text.length <= SNAPSHOT_MAX_BYTES && new TextEncoder().encode(text).byteLength <= SNAPSHOT_MAX_BYTES;
}

export interface SnapshotKindSpec {
  table: string;
  idNumeric: boolean;
  columns: readonly string[];
}

/** Structured-fact allowlists. Private free-text (genetic test notes,
 * competition notes) is deliberately excluded everywhere. */
export const SNAPSHOT_KIND_SPECS: Record<AttestableRecordKind, SnapshotKindSpec> = {
  horse_identity: {
    table: "horses",
    idNumeric: true,
    columns: ["id", "name_latin", "name_native", "sex_desc", "birth_year", "color_desc", "breed_desc",
      "father_id", "mother_id", "register_no", "uel_no", "microchip_no", "is_active", "updated_at"],
  },
  genetic_test: {
    table: "genetic_tests",
    idNumeric: true,
    columns: ["id", "horse_id", "test_type", "test_category", "result", "result_interpretation",
      "lab_name", "lab_accession", "tested_at", "verified", "certificate_media_id", "provenance", "created_at"],
  },
  media: {
    table: "horse_media",
    idNumeric: false,
    columns: ["id", "horse_id", "media_type", "role", "file_name", "mime_type", "size_bytes", "width", "height",
      "caption", "verification", "consent_state", "quarantined_at", "uploaded_by_user_id", "sort_order", "created_at", "updated_at"],
  },
  competition_result: {
    table: "competition_results",
    idNumeric: true,
    columns: ["id", "competition_id", "horse_id", "rider_name", "rider_club", "class_name", "placement",
      "placement_text", "score", "is_eliminated", "is_withdrawn", "provenance", "created_at"],
  },
};

const mediaSnapshotColumns = SNAPSHOT_KIND_SPECS.media.columns;
export const MEDIA_SNAPSHOT_COLUMNS = mediaSnapshotColumns;

export type SnapshotRow = Record<string, unknown>;

export async function readSnapshotRow(db: D1Database, kind: AttestableRecordKind, recordId: string): Promise<SnapshotRow | null> {
  const spec = SNAPSHOT_KIND_SPECS[kind];
  const row = await db.prepare(`SELECT ${spec.columns.join(",")} FROM ${spec.table} WHERE id=?`)
    .bind(recordId).first<SnapshotRow>();
  return row ?? null;
}

export async function readMediaSnapshotRow(db: D1Database, mediaId: string): Promise<SnapshotRow | null> {
  const row = await db.prepare(`SELECT ${MEDIA_SNAPSHOT_COLUMNS.join(",")} FROM horse_media WHERE id=?`)
    .bind(mediaId).first<SnapshotRow>();
  return row ?? null;
}

export interface BuiltSnapshot {
  canonicalJson: string;
  contentDigest: string;
  sourceRowVersions: string;
  rowDigests: Record<string, string>;
  serverVersionMarker: string;
}

/** WebCrypto SHA-256 (Workers + Node >= 18): same algorithm as
 * attestations.ts sha256Hex, kept local to avoid a runtime circular import. */
async function digestHex(text: string): Promise<string> {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function buildAttestationSnapshot(input: {
  recordKind: AttestableRecordKind;
  recordId: string;
  horseId: number;
  targetRow: SnapshotRow;
  evidenceRow: SnapshotRow | null;
  now?: Date;
}): Promise<BuiltSnapshot> {
  const capturedAt = (input.now ?? new Date()).toISOString();
  const payload = {
    schema_version: ATTESTATION_SNAPSHOT_SCHEMA_VERSION,
    record_kind: input.recordKind,
    record_id: input.recordId,
    horse_id: input.horseId,
    target: input.targetRow,
    evidence: input.evidenceRow,
    captured_at: capturedAt,
  };
  const canonicalJson = stableStringify(payload);
  if (!fitsSnapshot(canonicalJson)) {
    throw new HttpError(413, 'attestation_snapshot_too_large', 'The evidence snapshot exceeds the permitted size.');
  }
  const rowDigests: Record<string, string> = {
    [SNAPSHOT_KIND_SPECS[input.recordKind].table]: await digestHex(stableStringify(input.targetRow)),
  };
  if (input.evidenceRow) rowDigests[input.recordKind === "media" ? "evidence_media" : "horse_media"] = await digestHex(stableStringify(input.evidenceRow));
  const contentDigest = await digestHex(canonicalJson);
  return {
    canonicalJson,
    contentDigest,
    sourceRowVersions: stableStringify(rowDigests),
    rowDigests,
    serverVersionMarker: `snap:${ATTESTATION_SNAPSHOT_SCHEMA_VERSION}:${contentDigest.slice(0, 16)}`,
  };
}

/**
 * Commit-time column guard: one SQL predicate per allowlisted column, binding
 * the OBSERVED value. Engine-neutral null-safe equality distinguishes NULL from empty text. A row that changed in any
 * allowlisted column between the snapshot read and the INSERT refuses the
 * whole issuance (0 rows -> 409).
 */
export function columnGuardSql(alias: string, columns: readonly string[]): string {
  return columns.map((column) => `AND CAST(${alias}.${column} AS TEXT) IS NOT DISTINCT FROM CAST(? AS TEXT)`).join("\n");
}

export function columnGuardBinds(row: SnapshotRow, columns: readonly string[]): unknown[] {
  // Bind the TEXT form: both sides of the guard are CAST(... AS TEXT), so a
  // string bind is semantically identical on every engine — and node:sqlite
  // binds JS numbers as REAL, where CAST(55.0 AS TEXT)='55.0' would break
  // equality against an INTEGER column's '55'.
  return columns.map((column) => {
    const value = row[column];
    return value === null || value === undefined ? null : String(value);
  });
}

export function parseRowVersions(stored: string): Record<string, string> {
  try {
    const parsed = JSON.parse(stored) as unknown;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return Object.fromEntries(Object.entries(parsed as Record<string, unknown>).map(([k, v]) => [k, String(v)]));
    }
  } catch { /* fall through */ }
  return {};
}

export interface SnapshotVerificationRows {
  targetRow: SnapshotRow | null;
  evidenceRow: SnapshotRow | null;
}

/** Recompute the per-row digests from the CURRENT rows. Null row = removed. */
export async function readCurrentRowsForVerification(
  db: D1Database,
  kind: AttestableRecordKind,
  recordId: string,
  evidenceMediaId: string | null,
): Promise<SnapshotVerificationRows> {
  const targetRow = await readSnapshotRow(db, kind, recordId);
  const evidenceRow = evidenceMediaId ? await readMediaSnapshotRow(db, evidenceMediaId) : null;
  return { targetRow, evidenceRow };
}

export async function compareRowDigests(observed: Record<string, string>, current: SnapshotVerificationRows, kind: AttestableRecordKind): Promise<{
  matches: boolean;
  changed_tables: string[];
  removed_tables: string[];
}> {
  const changed: string[] = [];
  const removed: string[] = [];
  const targetTable = SNAPSHOT_KIND_SPECS[kind].table;
  if (current.targetRow === null) removed.push(targetTable);
  else if ((await digestHex(stableStringify(current.targetRow))) !== observed[targetTable]) changed.push(targetTable);
  const evidenceKey = kind === "media" ? "evidence_media" : "horse_media";
  if (Object.prototype.hasOwnProperty.call(observed, evidenceKey)) {
    if (current.evidenceRow === null) removed.push(evidenceKey);
    else if ((await digestHex(stableStringify(current.evidenceRow))) !== observed[evidenceKey]) changed.push(evidenceKey);
  }
  return { matches: changed.length === 0 && removed.length === 0, changed_tables: changed, removed_tables: removed };
}

/** Verify the stored canonical bytes against the stored digest (tamper
 * defense in depth, same discipline as registry extract payloads). */
export async function snapshotBytesMatchDigest(canonicalJson: string, contentDigest: string): Promise<boolean> {
  return (await digestHex(canonicalJson)) === contentDigest;
}

/** Re-derive the public markers from the verified frozen document. The old
 * v1 media-target/evidence table-key collision is recovered from these bytes;
 * stored row-marker JSON is never accepted as proof of current facts. */
export async function verifiedSnapshotMarkers(stored: {
  schema_version: number; canonical_json: string; content_digest: string;
}, expected: { record_kind: AttestableRecordKind; record_id: string; horse_id: number|null; evidence_media_id: string|null }) {
  if (stored.schema_version !== ATTESTATION_SNAPSHOT_SCHEMA_VERSION || typeof stored.canonical_json !== "string" ||
      !fitsSnapshot(stored.canonical_json) || !/^[0-9a-f]{64}$/.test(stored.content_digest) ||
      !await snapshotBytesMatchDigest(stored.canonical_json, stored.content_digest)) return null;
  const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
  const validRow = (v: unknown, columns: readonly string[]): v is SnapshotRow => object(v) &&
    Object.keys(v).length === columns.length && columns.every(k => Object.hasOwn(v,k) && (v[k] === null || ['number','string','boolean'].includes(typeof v[k])));
  let doc: unknown;
  try { doc = JSON.parse(stored.canonical_json); } catch { return null; }
  if (!object(doc) || doc.schema_version !== stored.schema_version || doc.record_kind !== expected.record_kind ||
      doc.record_id !== expected.record_id || doc.horse_id !== expected.horse_id ||
      typeof doc.captured_at !== 'string' || !Number.isFinite(Date.parse(doc.captured_at))) return null;
  if (!Object.hasOwn(SNAPSHOT_KIND_SPECS, expected.record_kind)) return null;
  const spec = SNAPSHOT_KIND_SPECS[expected.record_kind];
  if (!spec || !validRow(doc.target,spec.columns) || String(doc.target.id) !== expected.record_id ||
      Number(expected.record_kind === 'horse_identity' ? doc.target.id : doc.target.horse_id) !== expected.horse_id) return null;
  // The evidence FK is ON DELETE SET NULL. Preserve the frozen evidence
  // marker after deletion, so verification reports removal, not tampering.
  if (doc.evidence === null) { if (expected.evidence_media_id !== null) return null; }
  else if (!validRow(doc.evidence,MEDIA_SNAPSHOT_COLUMNS) || typeof doc.evidence.id !== 'string' ||
      (expected.evidence_media_id !== null && doc.evidence.id !== expected.evidence_media_id) ||
      Number(doc.evidence.horse_id) !== expected.horse_id) return null;
  // Only serialize again after bounding the shape: no untrusted nested keys.
  // A recomputed digest alone does not make a non-canonical document valid.
  if (Object.keys(doc).length !== 7 || stableStringify(doc) !== stored.canonical_json) return null;
  const markers: Record<string,string> = {[spec.table]:await digestHex(stableStringify(doc.target))};
  if (doc.evidence !== null) markers[expected.record_kind === 'media' ? 'evidence_media' : 'horse_media'] = await digestHex(stableStringify(doc.evidence));
  return { markers, capturedAt:doc.captured_at, serverVersionMarker:`snap:${stored.schema_version}:${stored.content_digest.slice(0,16)}` };
}
