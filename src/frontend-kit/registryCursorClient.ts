import type { PlatformClient, RegistryCursorPage, RegistryCursorParams } from '../contracts/platform';
import type { PlatformTransport } from './platformClient';
import { PlatformClientError } from './errors';
import { throwIfRequestAborted } from './transportErrors';

function invalidPage(): never {
  throw new PlatformClientError(502, 'invalid_registry_page', 'The registry returned an invalid page.');
}

function checkedPage(data: RegistryCursorPage, params: RegistryCursorParams) {
  const dir = params.dir ?? 'asc';
  const limit = params.limit ?? 24;
  if (!data || data.pageMode !== 'cursor-v1' || data.sort !== 'id' || data.dir !== dir ||
      !Number.isSafeInteger(limit) || limit < 1 || limit > 48 || data.limit !== limit ||
      data.total !== null || data.totalKind !== 'unknown' || typeof data.hasMore !== 'boolean' ||
      !Number.isSafeInteger(data.dataRevision) || data.dataRevision < 0 ||
      !Array.isArray(data.rows) || data.rows.length > limit) invalidPage();
  if (data.hasMore) {
    if (data.rows.length !== limit || typeof data.nextCursor !== 'string' ||
        !data.nextCursor.trim() || data.nextCursor.length > 512 || data.nextCursor === params.cursor) invalidPage();
  } else if (data.nextCursor !== null) invalidPage();
  let previous: number | undefined;
  for (const row of data.rows) {
    if (!row || !Number.isSafeInteger(row.id) || row.id <= 0 || row.is_active !== 1 ||
        typeof row.name_latin !== 'string' || 'microchip_no' in row || 'passport_no' in row ||
        (previous !== undefined && (dir === 'asc' ? row.id <= previous : row.id >= previous))) invalidPage();
    previous = row.id;
  }
  return data;
}

/** Shared read-only cursor method. Standalone skins can use this without
 * importing the authenticated command surface. No prefetch or automatic retry. */
export function createRegistryCursorPage(transport: PlatformTransport): PlatformClient['registry']['cursorPage'] {
  let deniedUntil = 0;
  return async (params = {}, request) => {
    const signal = request?.signal;
    throwIfRequestAborted(signal);
    const wait = Math.ceil((deniedUntil - Date.now()) / 1000);
    if (wait > 0) throw new PlatformClientError(429, 'rate_limited', 'Please wait before trying again.', { retry_after_seconds: wait });
    const query = new URLSearchParams({ pageMode: 'cursor-v1', sort: 'id' });
    for (const key of ['limit','dir','cursor','breed','sex','color'] as const) {
      const value = params[key];
      if (value !== undefined) query.set(key,String(value));
    }
    try {
      const data = await transport<RegistryCursorPage>(`/api/horses?${query}`, {
        signal, cache: 'no-store', credentials: 'omit', headers: { accept: 'application/json' },
      });
      throwIfRequestAborted(signal);
      return checkedPage(data,params);
    } catch (error) {
      throwIfRequestAborted(signal,error);
      if (error instanceof PlatformClientError && error.status === 429) {
        const seconds = (error.details as {retry_after_seconds?:number}|undefined)?.retry_after_seconds;
        const delay = typeof seconds === 'number' && Number.isSafeInteger(seconds) && seconds >= 0 ? Math.min(seconds,3600) : 60;
        deniedUntil = Math.max(deniedUntil, Date.now()+delay*1000);
        throw new PlatformClientError(429,error.code,error.message,{retry_after_seconds:Math.ceil((deniedUntil-Date.now())/1000)});
      }
      throw error;
    }
  };
}
