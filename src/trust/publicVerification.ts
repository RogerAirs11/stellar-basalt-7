import type { D1Database } from "@cloudflare/workers-types";
import { HttpError, json } from "../api/http";
import { effectiveAttestationStatus, PUBLIC_ATTESTATION_TARGET_SQL } from "./attestationStore";
import { readCurrentRowsForVerification, compareRowDigests, verifiedSnapshotMarkers } from "./snapshotSerializer";
import { VERIFICATION_LEVELS } from "./policy";
import type { AttestableRecordKind } from "./attestations";

export type AttestationVerificationState =
  | "current" | "source_changed" | "superseded" | "revoked"
  | "snapshot_tampered" | "unbound_legacy" | "expired" | "not_yet_valid"
  | "invalid_dates" | "issuer_suspended" | "issuer_retired" | "issuer_inactive";

export async function verifyAttestationHandler(db: D1Database, attestationId: string): Promise<Response> {
  // Snapshot and publication eligibility come from one database read. Do not
  // fetch or serialize private membership JSON or stored marker JSON here.
  const row = await db.prepare(`SELECT a.id,a.horse_id,a.record_kind,a.record_id,a.evidence_media_id,a.issued_at,a.expires_at,a.status,
    i.slug AS issuer_slug,i.name AS issuer_name,i.kind AS issuer_kind,i.status AS issuer_status,
    s.schema_version,s.canonical_json,s.content_digest
    FROM attestations a JOIN issuers i ON i.id=a.issuer_id JOIN horses h ON h.id=a.horse_id
    LEFT JOIN attestation_snapshots s ON s.attestation_id=a.id WHERE a.id=? AND ${PUBLIC_ATTESTATION_TARGET_SQL}`).bind(attestationId)
    .first<{ id:string; horse_id:number|null; record_kind:AttestableRecordKind; record_id:string; evidence_media_id:string|null; issued_at:string; expires_at:string|null; status:string; issuer_slug:string; issuer_name:string; issuer_kind:string; issuer_status:string; schema_version:number|null; canonical_json:string|null; content_digest:string|null }>();
  if (!row) throw new HttpError(404, "not_found", "Attestation not found");
  const effective = effectiveAttestationStatus(row);
  const snapshot = row.schema_version !== null;
  const verified = snapshot && row.canonical_json !== null && row.content_digest !== null
    ? await verifiedSnapshotMarkers({schema_version:row.schema_version!,canonical_json:row.canonical_json,content_digest:row.content_digest},row) : null;
  let state: AttestationVerificationState;
  let source_detail: { changed_tables?: string[]; removed_tables?: string[] } | null = null;
  if (row.status === "revoked") state = "revoked";
  else if (row.status === "superseded") state = "superseded";
  else if (!snapshot) state = "unbound_legacy";
  else if (!verified) state = "snapshot_tampered";
  else {
    const current = await readCurrentRowsForVerification(db, row.record_kind, row.record_id, row.evidence_media_id);
    const comparison = await compareRowDigests(verified.markers, current, row.record_kind);
    if (!comparison.matches) {
      state = "source_changed";
      source_detail = { changed_tables: comparison.changed_tables, removed_tables: comparison.removed_tables };
    } else if (effective === "expired" || effective === "not_yet_valid" || effective === "invalid_dates") state = effective;
    else if (effective === "issuer_suspended" || effective === "issuer_retired" || effective === "issuer_inactive") state = effective;
    else if (effective !== "active") state = "unbound_legacy";
    else state = "current";
  }
  // Recheck visibility and lifecycle after reading current private facts.
  // A withdrawal/issuer transition observed during this request refuses the
  // response rather than certifying from an earlier authorization decision.
  const stillVisible = await db.prepare(`SELECT 1 AS visible FROM attestations a JOIN issuers i ON i.id=a.issuer_id JOIN horses h ON h.id=a.horse_id
    WHERE a.id=? AND a.status=? AND i.status=? AND ${PUBLIC_ATTESTATION_TARGET_SQL}`).bind(row.id,row.status,row.issuer_status).first();
  if (!stillVisible) throw new HttpError(404,"not_found","Attestation not found");
  return json({
    attestation_id:row.id, issuer:{slug:row.issuer_slug,name:row.issuer_name,kind:row.issuer_kind,status:row.issuer_status},
    record_kind:row.record_kind,record_id:row.record_id,horse_id:row.horse_id,issued_at:row.issued_at,expires_at:row.expires_at,
    status:row.status,effective_status:effective,verification_state:state,source_detail,
    snapshot:verified ? {schema_version:row.schema_version,content_digest:row.content_digest,source_row_versions:verified.markers,
      scope_authority:{redacted:true},captured_at:verified.capturedAt,is_private:true} : null,
    server_derived_source_version:verified?.serverVersionMarker ?? null,limitations:VERIFICATION_LEVELS.issuer_attested,
    note:"Public verification reports snapshot consistency, not national authority or permission to view the underlying evidence.",
  });
}
