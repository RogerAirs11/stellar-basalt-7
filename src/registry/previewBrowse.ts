import { HttpError, json } from '../api/http';
import { checkedReadRows, nonnegativeInteger, readUnavailable } from '../db/readResults';
import { PUBLIC_HORSE_FIELDS } from '../db/types';
import { normalizePublicHorseRecord } from '../db/publicProjection';
import { registryHorseProjectionSql } from './publicHorseProjection';

/** Explicit small D1-authoritative preview. No count, deep offset, FTS or
 * ranking scan. Never advertise this slice as the complete registry. */
export async function registryPreview(env: Env, url: URL): Promise<Response> {
  const params = url.searchParams;
  const size = params.get('limit') ?? '48';
  if (params.get('pageMode') !== 'preview-v1' || params.getAll('pageMode').length !== 1 ||
      params.getAll('limit').length > 1 || [...params.keys()].some(k => k !== 'pageMode' && k !== 'limit') ||
      !/^[1-9]\d?$/.test(size) || Number(size) > 48) {
    throw new HttpError(400, 'invalid_preview_query', 'The registry preview supports a maximum of 48 records in ID order.');
  }
  // Do not add this contract to replica routing before provider qualification.
  if (env.DB_RUNTIME && (env.DB_RUNTIME.active !== 'd1' || env.DB_RUNTIME.failoverUsed)) {
    readUnavailable('registry_preview_unavailable');
  }
  const limit = Number(size);
  const index = ['test','local','development'].includes(env.APP_ENV ?? '') ? '' : ' INDEXED BY idx_horses_active_id';
  const where = 'h.deleted_at IS NULL AND h.is_active=1';
  const sql = `WITH page_ids AS MATERIALIZED (SELECT h.id FROM horses h${index} WHERE ${where} ORDER BY h.id LIMIT ?)
    ${registryHorseProjectionSql('FROM page_ids page CROSS JOIN horses h ON h.id=page.id',where,'preview')} ORDER BY page.id`;
  let result: unknown;
  try { result = await env.DB.prepare(sql).bind(limit).all(); }
  catch { readUnavailable('registry_preview_unavailable'); }
  const rows = checkedReadRows(result, limit, 'registry_preview_unavailable');
  let previous = 0;
  const projected = rows.map(row => {
    const id = nonnegativeInteger(row.id);
    if (!id || id <= previous || nonnegativeInteger(row.is_active) !== 1) readUnavailable('registry_preview_unavailable');
    previous = id;
    const allowed = [...PUBLIC_HORSE_FIELDS.filter(f=>f!=='microchip_no'),'father_name','father_name_native','mother_name','mother_name_native','owner_name','owner_name_native','breeder_name','breeder_name_native'];
    return normalizePublicHorseRecord({...Object.fromEntries(allowed.map(k=>[k,row[k]??null])),id});
  });
  return json({ pageMode:'preview-v1', rows:projected, limit, sort:'id', dir:'asc', total:null, totalKind:'unknown' });
}
