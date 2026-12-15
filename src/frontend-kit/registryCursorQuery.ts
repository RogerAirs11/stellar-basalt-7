import type { RegistryBrowseParams, RegistryCursorParams } from '../contracts/platform';

/** Choose the cursor path only when the result scope is identical to legacy browse.
 * Legacy defaults to 50, which is not a supported cursor size. */
export function asCursorQuery(params: RegistryBrowseParams): RegistryCursorParams | null {
  if ((params.sort ?? 'id') !== 'id' || (params.offset ?? 0) !== 0) return null;
  const limit = params.limit ?? 50;
  if (!Number.isInteger(limit) || limit < 1 || limit > 48) return null;
  const dir = params.dir ?? 'asc';
  if (dir !== 'asc' && dir !== 'desc') return null;
  const query: RegistryCursorParams = {limit,dir};
  let filtered = false;
  for (const [key,value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '' || ['sort','dir','offset','limit','lang'].includes(key)) continue;
    if (filtered || !['breed','sex','color'].includes(key) || typeof value !== 'string') return null;
    const normalized = value.trim();
    if (!normalized || /[\x00-\x1f\x7f]/.test(normalized) || new TextEncoder().encode(normalized).length > (key==='sex'?80:120)) return null;
    query[key as 'breed'|'sex'|'color'] = normalized;
    filtered = true;
  }
  return query;
}
