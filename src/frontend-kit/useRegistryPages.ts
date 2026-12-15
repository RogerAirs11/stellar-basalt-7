import { useState } from 'react';
import {firstPage,nextPage,previousPage} from './cursorTrail';
import type { PlatformClient, RegistryBrowseParams } from '../contracts/platform';
import { useLatestAsyncValue } from './useLatestAsyncValue';
import { isPlatformClientError } from './errors';

import { asCursorQuery } from './registryCursorQuery';
export { asCursorQuery } from './registryCursorQuery';

type Registry = PlatformClient['registry'];
export function useRegistryPages(browse: Registry['browse'], cursorPage: Registry['cursorPage'], params: RegistryBrowseParams, enabled: boolean, fa: boolean, debounceMs = 0) {
  const query = enabled ? asCursorQuery(params) : null;
  const key = JSON.stringify([params,!!query]);
  const [stack,setStack] = useState(()=>({key,browse,cursorPage,trail:firstPage()}));
  // Reset synchronously. Returning to an old filter must not resurrect its cursor.
  const current = stack.key===key && stack.browse===browse && stack.cursorPage===cursorPage ? stack : {key,browse,cursorPage,trail:firstPage()};
  if (current!==stack) setStack(current);
  const trail = current.trail;
  const cursor = trail.tokens[trail.tokens.length-1];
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
      const page=await cursorPage({...query,cursor:cursor||undefined},{signal});
      if(page.nextCursor && trail.tokens.includes(page.nextCursor))throw Error('Repeated continuation');
      return page;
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
    ...result, cursorMode:!!query, pageNumber:trail.page, canNext:!!next,
    atHistoryBoundary:trail.page>1 && trail.tokens.length===1,
    next:()=>{if(next)setStack({...current,trail:nextPage(trail,next)});},
    previous:()=>{if(trail.tokens.length>1)setStack({...current,trail:previousPage(trail)});},
    restart:()=>{setStack({...current,trail:firstPage()});setAttempt(n=>n+1);},
  };
}
