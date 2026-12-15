import { HttpError } from '../api/http';
import { record } from '../db/readResults';
import type { RegistryCursorPage, HorseRecord } from '../contracts/platform';

// Public active horses only. No derived snapshot or broad aggregate is trusted.
const filters = { breed: 'breed_desc', sex: 'sex_desc', color: 'color_desc' } as const;
const allowed = new Set(['pageMode','cursor','sort','dir','limit', ...Object.keys(filters)]);
const utf8 = new TextEncoder();
const ttl = 15 * 60;
let localKey: string | undefined;
function invalid(): never { throw new HttpError(400,'invalid_browse_query','Use ID order and at most one exact breed, sex or color filter.'); }
function reset(): never { throw new HttpError(409,'browse_cursor_reset','This page has expired or the registry changed. Restart from page one.'); }
function unavailable(): never { throw new HttpError(503,'browse_cursor_unavailable','Registry paging is temporarily unavailable.'); }

function parameters(url: URL) {
  const p = url.searchParams;
  const seen = new Set<string>();
  p.forEach((_, key) => {
    if (!allowed.has(key) || seen.has(key)) invalid();
    seen.add(key);
  });
  const dir = p.get('dir') ?? 'asc';
  const size = p.get('limit') ?? '24';
  if (p.get('pageMode') !== 'cursor-v1' || (p.get('sort') ?? 'id') !== 'id' ||
      !['asc','desc'].includes(dir) || !/^[1-9]\d?$/.test(size) || Number(size)>48) invalid();
  const fields = (Object.keys(filters) as (keyof typeof filters)[]).filter(k => p.has(k));
  if (fields.length > 1) invalid();
  const field = fields[0];
  const value = field ? p.get(field)!.trim() : '';
  if (field && (!value || utf8.encode(value).length > (field === 'sex' ? 80 : 120) || /[\x00-\x1f\x7f]/.test(value))) invalid();
  return { field, value, dir: dir as 'asc'|'desc', limit: Number(size), cursor:p.get('cursor') };
}

export function registryCursorConfigured(env: Env): boolean {
  if (env.DB_RUNTIME?.failoverUsed || (env.DB_RUNTIME && env.DB_RUNTIME.active !== 'd1')) return false;
  if (env.REGISTRY_CURSOR_SECRET) return env.REGISTRY_CURSOR_SECRET.trim().length >= 32;
  return ['test','local','development'].includes(env.APP_ENV);
}

async function signingKey(env: Env) {
  let secret = env.REGISTRY_CURSOR_SECRET;
  if (!secret && ['test','local','development'].includes(env.APP_ENV)) {
    secret = localKey ??= crypto.randomUUID()+crypto.randomUUID();
  }
  if (!secret || secret.trim().length < 32) unavailable();
  return crypto.subtle.importKey('raw',utf8.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
}

const hex = (b: ArrayBuffer) => Array.from(new Uint8Array(b), n=>n.toString(16).padStart(2,'0')).join('');
const positive = (n: number) => Number.isSafeInteger(n) && n > 0;

/** The caller supplies the same public-only projection and DTO normalizer as
 * legacy browse. All ordering expressions are fixed; no user SQL fragments. */
export async function cursorBrowse(env: Env, url: URL,
  projection: (from: string, where: string) => string,
  normalize: (row: Record<string,unknown>) => Record<string,unknown>,
): Promise<RegistryCursorPage> {
  const {field,value,dir,limit,cursor} = parameters(url);
  if (!registryCursorConfigured(env)) unavailable();
  const key = await signingKey(env);
  const scope = JSON.stringify(['public-active-v1','cursor-v1','d1','id',dir,limit,field ?? '',value]);
  const message = (data:string) => utf8.encode(scope+'\n'+data);
  const now = Math.floor(Date.now()/1000);
  let anchor: number | undefined, previousRevision: number | undefined;
  if (cursor !== null) {
    const m = /^(\d{1,16})\.(\d{1,16})\.(\d{10})\.([0-9a-f]{64})$/.exec(cursor);
    if (!m) reset();
    anchor = Number(m[1]); previousRevision = Number(m[2]);
    const expires = Number(m[3]);
    const signature = Uint8Array.from(m[4].match(/../g)!, pair => parseInt(pair,16));
    if (!positive(anchor) || !Number.isSafeInteger(previousRevision) || expires <= now || expires > now+ttl ||
        !await crypto.subtle.verify('HMAC',key,signature,message(cursor.slice(0,-65)))) reset();
  }
  const args: (string|number)[] = [];
  let where = 'h.deleted_at IS NULL AND h.is_active=1';
  if (field) { where += ` AND h.${filters[field]} COLLATE NOCASE=?`; args.push(value); }
  if (anchor !== undefined) { where += dir === 'asc' ? ' AND h.id>?' : ' AND h.id<?'; args.push(anchor); }
  const direction = dir === 'asc' ? 'ASC' : 'DESC';
  // The one-row revision and page share D1's transactional batch. PK seek or
  // 0127 active facet + id index. Only project the lookahead window.
  // A primary-key scan may cross an arbitrarily large inactive ID range.
  // Production requires the existing D1 operations index for unfiltered pages;
  // never silently downgrade when a database has not been prepared.
  const activeIndex = !field && !['local','test','development'].includes(env.APP_ENV)
    ? ' INDEXED BY idx_horses_active_id' : '';
  const page = `WITH page_ids AS MATERIALIZED (SELECT h.id FROM horses h${activeIndex} WHERE ${where} ORDER BY h.id ${direction} LIMIT ?)
    ${projection('FROM page_ids page CROSS JOIN horses h ON h.id=page.id','h.deleted_at IS NULL AND h.is_active=1')}
    ORDER BY page.id ${direction}`;
  const readPage = () => env.DB.batch([
    env.DB.prepare('SELECT canonical_revision FROM registry_state WHERE id=1'),
    env.DB.prepare(page).bind(...args,limit+1),
  ]);
  let batch: Awaited<ReturnType<typeof readPage>>;
  try { batch = await readPage(); }
  catch (error) {
    if (activeIndex && /no such index:\s*idx_horses_active_id\b/i.test(String(error))) unavailable();
    throw error;
  }
  if (!Array.isArray(batch) || batch.length !== 2) unavailable();
  const [state, result] = batch;
  const revision = (state?.results?.[0] as {canonical_revision?: number}|undefined)?.canonical_revision;
  if (state?.success !== true || result?.success !== true || !Array.isArray(state.results) || state.results.length !== 1 || typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision<0 ||
      !Array.isArray(result?.results) || result.results.length > limit+1) unavailable();
  if (previousRevision !== undefined && previousRevision !== revision) reset();
  // Validate the lookahead too: a malformed or non-monotonic record must
  // never create a false hasMore, a repeated cursor or an endless page loop.
  let previousId = anchor;
  const normalized = result.results.map(row => {
    if (!record(row) || typeof row.id !== 'number' || !positive(row.id) ||
        (previousId !== undefined && (dir === 'asc' ? row.id <= previousId : row.id >= previousId))) unavailable();
    previousId = row.id;
    const {microchip_no: _chip, ...projected} = normalize(row);
    if (projected.id !== row.id) unavailable();
    return projected as unknown as HorseRecord;
  });
  const hasMore = normalized.length > limit;
  const rows = normalized.slice(0,limit);
  let nextCursor: string | null = null;
  if (hasMore) {
    const id = Number(rows[rows.length-1].id);
    if (!positive(id)) unavailable();
    const data = `${id}.${revision}.${now+ttl}`;
    nextCursor = `${data}.${hex(await crypto.subtle.sign('HMAC',key,message(data)))}`;
  }
  return {pageMode:'cursor-v1', rows, limit, sort:'id', dir, total:null, totalKind:'unknown', dataRevision:revision, hasMore, nextCursor};
}
