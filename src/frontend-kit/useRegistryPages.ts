import { useState } from 'react';
import type { PlatformClient, RegistryBrowseParams, RegistryCursorParams } from '../contracts/platform';
import { useLatestAsyncValue } from './useLatestAsyncValue';
import { isPlatformClientError } from './errors';

/** Only select a cursor when every requested predicate has identical semantics.
 * False is a real boolean filter. Unsupported combinations retain legacy browse. */
export function asCursorQuery(params: RegistryBrowseParams): RegistryCursorParams | null {
  if ((params.sort ?? 'id') !== 'id' || (params.offset ?? 0) !== 0) return null;
  const limit = params.limit ?? 24;
  if (!Number.isInteger(limit) || limit < 1 || limit > 48) return null;
  const query: RegistryCursorParams = {limit,dir:params.dir ?? 'asc'};
  let filtered = false;
  for (const [key,value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '' || ['sort','dir','offset','limit','lang'].includes(key)) continue;
    if (filtered || !['breed','sex','color'].includes(key) || typeof value !== 'string' || !value.trim()) return null;
    if (new TextEncoder().encode(value).length > (key==='sex'?80:120)) return null;
    query[key as 'breed'|'sex'|'color'] = value;
    filtered = true;
  }
  return query;
}

type Registry = PlatformClient['registry'];
export function useRegistryPages(browse: Registry['browse'], cursorPage: Registry['cursorPage'], params: RegistryBrowseParams, enabled: boolean, fa: boolean, debounceMs = 0) {
  const query = enabled ? asCursorQuery(params) : null;
  const key = JSON.stringify([params,!!query]);
  const [stack,setStack] = useState({key,browse,cursorPage,cursors:['']});
  // Reset synchronously. Returning to an old filter must not resurrect its cursor.
  const current = stack.key===key && stack.browse===browse && stack.cursorPage===cursorPage ? stack : {key,browse,cursorPage,cursors:['']};
  if (current!==stack) setStack(current);
  const trail = current.cursors;
  const cursor = trail[trail.length-1];
  const [attempt,setAttempt] = useState(0);
  const result = useLatestAsyncValue(async signal=>{
    if (debounceMs > 0) {
      await new Promise<void>((resolve,reject)=>{
        const cancel=()=>{clearTimeout(timer);reject(signal.reason);};
        const timer=setTimeout(()=>{signal.removeEventListener('abort',cancel);resolve();},debounceMs);
        signal.addEventListener('abort',cancel,{once:true});
        if(signal.aborted)cancel();
      });
      if(signal.aborted)throw signal.reason;
    }
    try {
      if (!query) return await browse(params,{signal});
      return await cursorPage({...query,cursor:cursor||undefined},{signal});
    } catch (cause) {
      if (isPlatformClientError(cause)) {
        if (cause.status===409) throw Error(fa?'صفحه منقضی شده یا فهرست تغییر کرده است. از ابتدا شروع کنید.':'The registry changed or this page expired. Start from the first page.');
        if (cause.status===429) throw Error(fa?'به حد مجاز درخواست رسیدید. کمی صبر کنید.':'Request limit reached. Please wait before trying again.');
      }
      throw Error(fa?'مرور فهرست در دسترس نیست.':'Registry paging is unavailable.');
    }
  },[browse,cursorPage,key,cursor,attempt,debounceMs,fa]);
  const next = result.data && 'nextCursor' in result.data ? result.data.nextCursor : null;
  return {
    ...result, cursorMode:!!query, pageNumber:trail.length, canNext:!!next,
    next:()=>{if(next)setStack({...current,cursors:[...trail,next]});},
    previous:()=>{if(trail.length>1)setStack({...current,cursors:trail.slice(0,-1)});},
    restart:()=>{setStack({...current,cursors:['']});setAttempt(n=>n+1);},
  };
}
