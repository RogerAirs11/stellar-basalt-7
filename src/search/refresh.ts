import { materializePendingMutationSearchWork } from "../audit/mutationJournal";
import { normalizeText } from "./normalize";
import { isSupabaseD1Database } from "../db/supabaseCompat";

type SearchSource = {
  id: number; row_version: number; last_mutation_id: string | null; name_latin: string; name_native: string | null;
  register_no: string | null; uel_no: string | null; life_number: string | null;
  birth_place_desc: string | null; imported_from_desc: string | null; birth_year: number | null;
  sex_desc: string | null; color_desc: string | null; breed_desc: string | null;
  main_strain_desc: string | null; sub_strain_desc: string | null;
  father_name: string | null; mother_name: string | null; owners: string | null; breeders: string | null;
  importers: string | null; passport_receivers: string | null; aliases: string | null;
};

// This exact marker requests a serializable PostgreSQL write transaction;
// it is an ordinary harmless SELECT on SQLite/D1/Turso.
const SEARCH_PUBLISH_MARKER = "SELECT 1 AS search_publish_serializable";
function searchSourceSql(postgres: boolean): string {
  const personName = "trim(COALESCE(p.name_latin,'') || ' ' || COALESCE(p.name_native,''))";
  const people = (role: string) => {
    const from = `FROM horse_people hp JOIN people p ON p.id=hp.person_id WHERE hp.horse_id=h.id AND hp.role='${role}' AND p.deleted_at IS NULL`;
    return postgres ? `(SELECT string_agg(${personName},' ' ORDER BY hp.person_id) ${from})`
      : `(SELECT group_concat(value,' ') FROM (SELECT ${personName} AS value ${from} ORDER BY hp.person_id))`;
  };
  const aliases = postgres ? "(SELECT string_agg(a.alias,' ' ORDER BY a.id) FROM horse_aliases a WHERE a.horse_id=h.id)"
    : "(SELECT group_concat(value,' ') FROM (SELECT a.alias AS value FROM horse_aliases a WHERE a.horse_id=h.id ORDER BY a.id))";
  return `
    SELECT h.id,h.name_latin,h.name_native,h.register_no,h.uel_no,h.life_number,
           h.birth_place_desc,h.imported_from_desc,h.birth_year,h.sex_desc,h.color_desc,h.breed_desc,h.main_strain_desc,h.sub_strain_desc,h.row_version,h.last_mutation_id,
           trim(COALESCE(f.name_latin,'') || ' ' || COALESCE(f.name_native,'')) AS father_name,
           trim(COALESCE(m.name_latin,'') || ' ' || COALESCE(m.name_native,'')) AS mother_name,
           ${people("owner")} AS owners,
           ${people("breeder")} AS breeders,
           ${people("importer")} AS importers,
           ${people("passport_receiver")} AS passport_receivers,
           ${aliases} AS aliases
    FROM horses h LEFT JOIN horses f ON f.id=h.father_id AND f.deleted_at IS NULL AND f.is_active=1 LEFT JOIN horses m ON m.id=h.mother_id AND m.deleted_at IS NULL AND m.is_active=1
    WHERE h.id=? AND h.deleted_at IS NULL AND h.is_active=1
  `;
}
const SOURCE_KEYS = ["id", "row_version", "last_mutation_id", "name_latin", "name_native", "register_no", "uel_no", "life_number", "birth_place_desc", "imported_from_desc", "birth_year", "sex_desc", "color_desc", "breed_desc", "main_strain_desc", "sub_strain_desc", "father_name", "mother_name", "owners", "breeders", "importers", "passport_receivers", "aliases"] as const satisfies readonly (keyof SearchSource)[];
const PENDING_JOURNAL = `entity_type='horse' AND search_status='pending' AND status IN ('intent','committed') AND (entity_id=? OR id=(SELECT last_mutation_id FROM horses WHERE id=?))`;
const MAX_JOURNAL_ACK = 20;

// Compatibility protocol for migration 0004: reserve one diagnostic state
// in last_error while a worker owns this row. No DDL, raw error text, changes
// to producer reasons or timestamp-based identity. INSERTs omit last_error,
// so an identical delete/reinsert cannot inherit the previous claim. A claim
// is not an enqueue revision: coalesced work still needs the source guard.
const CLAIMABLE = `(last_error IS NULL OR substr(last_error,1,13)<>'search-lease:'
  OR substr(last_error,14,19)<=CURRENT_TIMESTAMP)`;
const OWNED = `horse_id=? AND last_error=? AND substr(last_error,14,19)>CURRENT_TIMESTAMP`;

async function claimSearch(db:D1Database, horseId:number):Promise<string|null> {
  const result = await db.prepare(`UPDATE horse_search_reindex_queue
    SET last_error='search-lease:' || datetime('now','+90 seconds') || ':' || ?
    WHERE horse_id=? AND ${CLAIMABLE} RETURNING last_error`)
    .bind(crypto.randomUUID(),horseId).first<{last_error:string}>();
  return result?.last_error ?? null;
}

async function runRefresh(db:D1Database, horseId:number, queueOnly:boolean):Promise<boolean> {
  const claim = await claimSearch(db,horseId);
  if (!claim && (queueOnly || await db.prepare('SELECT 1 FROM horse_search_reindex_queue WHERE horse_id=?').bind(horseId).first())) return false;
  try {
    return await publishSearch(db,horseId,claim);
  } catch (cause) {
    // Never replay an ambiguous commit. The exact live claim is the only
    // row allowed to rotate; a committed publication consumed that marker.
    if (claim) {
      try {
        await db.prepare(`UPDATE horse_search_reindex_queue
          SET attempts=attempts+1,last_error='search_refresh_failed',queued_at=CURRENT_TIMESTAMP
          WHERE ${OWNED}`).bind(horseId,claim).run();
      } catch { /* Expiry recovers abandoned claims. Keep the original error. */ }
    }
    throw cause;
  }
}

/** Read/normalize outside the write transaction, then compare the actual
 * projection inputs inside the same atomic publication/acknowledgement batch.
 * A failed fence leaves the queue and journal pending; never acknowledge a
 * newer mutation that was not observed before reading the source. A bounded
 * batch is safe to retry after inspection, not by replaying an uncertain write.
 * Related source fields (parents, people, aliases) are compared as well as
 * row_version, since not every related edit increments the horse version. */
export async function refreshHorseSearch(db: D1Database, horseId: number): Promise<boolean> {
  return runRefresh(db,horseId,false);
}

async function publishSearch(db:D1Database,horseId:number,claim:string|null):Promise<boolean> {
  const pending = await db.prepare(`SELECT id FROM canonical_mutation_log WHERE ${PENDING_JOURNAL} ORDER BY created_at,id LIMIT ?`)
    .bind(String(horseId),horseId,MAX_JOURNAL_ACK).all<{ id: string }>();
  const postgres = isSupabaseD1Database(db);
  const sourceSql = searchSourceSql(postgres);
  const row = await db.prepare(sourceSql).bind(horseId).first<SearchSource>();
  const fresh = row
    ? `EXISTS(SELECT 1 FROM (${sourceSql}) AS source WHERE ${SOURCE_KEYS.map(key=>`source.${key} IS ?`).join(" AND ")})`
    : `NOT EXISTS(SELECT 1 FROM horses WHERE id=? AND deleted_at IS NULL AND is_active=1)`;
  const fence = row ? [horseId, ...SOURCE_KEYS.map(key=>row[key] ?? null)] : [horseId];
  const statements: D1PreparedStatement[] = [];
  if (postgres) statements.push(db.prepare(SEARCH_PUBLISH_MARKER));
  // Check expiry ONCE while taking the transactional write lock. Do not let
  // a clock boundary separate FTS deletion from insertion. The publishing
  // marker exists only inside this batch; rollback restores the old lease.
  const marker = `search-publish:${crypto.randomUUID()}`;
  if (claim) statements.push(db.prepare(`UPDATE horse_search_reindex_queue SET last_error=? WHERE ${OWNED}`)
    .bind(marker,horseId,claim));
  const ownership = claim
    ? 'EXISTS (SELECT 1 FROM horse_search_reindex_queue WHERE horse_id=? AND last_error=?)'
    : 'NOT EXISTS (SELECT 1 FROM horse_search_reindex_queue WHERE horse_id=?)';
  const guard = `${fresh} AND ${ownership}`;
  fence.push(horseId);
  if (claim) fence.push(marker);
  // Keep external-content FTS deletes before the source deletion. All deletes,
  // inserts, and acknowledgements are one transaction, not two visible batches.
  if (!postgres) {
    statements.push(db.prepare(`DELETE FROM horse_search_fts WHERE rowid=? AND ${guard}`).bind(horseId,...fence),
      db.prepare(`DELETE FROM horse_search_trigram WHERE rowid=? AND ${guard}`).bind(horseId,...fence));
  }
  statements.push(db.prepare(`DELETE FROM horse_search_source WHERE horse_id=? AND ${guard}`).bind(horseId,...fence));
  if (row) {
    const nameLatin = normalizeText(row.name_latin);
    const nameNative = normalizeText(row.name_native);
    const identifiers = normalizeText([row.register_no].filter(Boolean).join(" "));
    const owners = normalizeText(row.owners);
    const breeders = normalizeText(row.breeders);
    const importers = normalizeText(row.importers);
    const passportReceivers = normalizeText(row.passport_receivers);
    const aliases = normalizeText(row.aliases);
    const fatherName = normalizeText(row.father_name);
    const motherName = normalizeText(row.mother_name);
    const places = normalizeText([row.birth_place_desc,row.imported_from_desc].filter(Boolean).join(" "));
    const breed = normalizeText([row.breed_desc,row.main_strain_desc,row.sub_strain_desc].filter(Boolean).join(" "));
    const allText = normalizeText([row.id,nameLatin,nameNative,identifiers,owners,breeders,importers,passportReceivers,aliases,fatherName,motherName,places,breed,row.birth_year,row.sex_desc,row.color_desc].filter((v) => v !== null && v !== undefined).join(" "));

    const values = [row.id,nameLatin,nameNative,identifiers,owners,breeders,fatherName,motherName,places,breed,allText];
    const projection = `SELECT ?,?,?,?,?,?,?,?,?,?,? WHERE ${guard}`;
    statements.push(db.prepare(`INSERT INTO horse_search_source(horse_id,name_latin,name_native,identifiers,owners,breeders,father_name,mother_name,places,breed,all_text) ${projection}`).bind(...values,...fence));
    if (!postgres) {
      statements.push(db.prepare(`INSERT INTO horse_search_fts(rowid,name_latin,name_native,identifiers,owners,breeders,father_name,mother_name,places,breed,all_text) ${projection}`).bind(...values,...fence),
        db.prepare(`INSERT INTO horse_search_trigram(rowid,all_text) SELECT ?,? WHERE ${guard}`).bind(row.id,allText,...fence));
    }
  }
  const ids = pending.results.map(item=>item.id);
  if (ids.length) statements.push(db.prepare(`UPDATE canonical_mutation_log SET search_status='complete',updated_at=CURRENT_TIMESTAMP WHERE ${PENDING_JOURNAL} AND id IN (${ids.map(()=>"?").join(",")}) AND ${guard}`)
    .bind(String(horseId),horseId,...ids,...fence));
  const publishedIndex=statements.length;
  statements.push(db.prepare(`SELECT 1 AS published WHERE ${guard}`).bind(...fence));
  if (claim) {
    statements.push(db.prepare(`DELETE FROM horse_search_reindex_queue WHERE horse_id=? AND last_error=?
      AND NOT EXISTS(SELECT 1 FROM canonical_mutation_log WHERE ${PENDING_JOURNAL}) AND ${guard}`)
      .bind(horseId,marker,String(horseId),horseId,...fence));
    // If source changed or the captured journal window was incomplete, leave
    // the remaining work eligible for a subsequent pass, not a stuck lease.
    statements.push(db.prepare(`UPDATE horse_search_reindex_queue SET last_error=NULL
      WHERE horse_id=? AND last_error=?`).bind(horseId,marker));
  }
  const results = await db.batch(statements);
  return Number((results[publishedIndex]?.results[0] as { published?: number } | undefined)?.published ?? 0) === 1;
}

export async function queueChildSearchRefresh(db: D1Database, parentId: number, reason = "parent_name_changed"): Promise<number> {
  const result = await db.prepare(`
    INSERT OR IGNORE INTO horse_search_reindex_queue(horse_id,reason)
    SELECT id,? FROM horses WHERE deleted_at IS NULL AND (father_id=? OR mother_id=?)
  `).bind(reason,parentId,parentId).run();
  return Number(result.meta.changes ?? 0);
}

export async function processSearchReindexQueue(db: D1Database, limit = 3): Promise<{ processed: number; failed: number; remaining: number }> {
  const safeLimit = Number.isFinite(limit) ? Math.max(1, Math.min(Math.trunc(limit), 3)) : 3;
  await materializePendingMutationSearchWork(db, safeLimit);
  const jobs = await db.prepare(`SELECT horse_id FROM horse_search_reindex_queue
    WHERE ${CLAIMABLE} ORDER BY queued_at,horse_id LIMIT ?`).bind(safeLimit).all<{horse_id:number}>();
  let processed = 0; let failed = 0;
  for (const job of jobs.results) {
    try {
      if (await runRefresh(db, job.horse_id, true)) processed++;
      else failed++; // changed source or concurrent claim: do not acknowledge
    } catch {
      failed++;
    }
  }
  const row = await db.prepare("SELECT COUNT(*) AS count FROM horse_search_reindex_queue").first<{ count: number }>();
  return { processed, failed, remaining: Number(row?.count ?? 0) };
}
