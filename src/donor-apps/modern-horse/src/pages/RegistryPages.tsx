import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../i18n';
import { mapRow, type RegistryRow } from '../live';
import { PublicRecordList } from './RegistrySearch';
import { inputCls } from '../components/ui';
import type { Horse } from '../data';
import { createFetchPlatformTransport } from '../../../../frontend-kit/platformClient';
import {firstPage,nextPage,previousPage} from '../../../../frontend-kit/cursorTrail';
import { createRegistryCursorPage } from '../../../../frontend-kit/registryCursorClient';
import { isPlatformClientError } from '../../../../frontend-kit/errors';

// Same method as platform.registry.cursorPage, without the write clients.
const cursorPage = createRegistryCursorPage(createFetchPlatformTransport());

type Query = { field:'breed'|'sex'|'color'; value:string; dir:'asc'|'desc' };
const initial: Query = { field:'breed', value:'', dir:'asc' };
type Result = { rows:Horse[]; next:string|null };
type Failure = 'expired'|'limited'|'offline'|'invalid';
const control = 'min-h-11 rounded-xl border border-line bg-surface px-3 text-sm font-semibold disabled:opacity-50';

/** Isolated paging view. No additions to HORSES, prefetch or client-side
 * filtering: the server determines every match and rechecks publication. */
export function RegistryPages() {
  const { tx,n } = useI18n();
  const [draft,setDraft] = useState(initial);
  const [query,setQuery] = useState(initial);
  const [history,setHistory] = useState(firstPage);
  const [attempt,retry] = useState(0);
  const [result,setResult] = useState<Result|null>(null);
  const [failure,setFailure] = useState<Failure|null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [blockedUntil,setBlockedUntil] = useState(0);
  const [wait,setWait] = useState(0);
  useEffect(()=>{
    if(!blockedUntil)return;
    const update=()=>{
      const left=Math.max(0,Math.ceil((blockedUntil-Date.now())/1000));
      setWait(left);
      if(!left)setBlockedUntil(0);
    };
    update();
    const timer=window.setInterval(update,1000);
    return ()=>window.clearInterval(timer);
  },[blockedUntil]);
  const cursor = history.tokens[history.tokens.length-1];
  const boundary=history.page>1 && history.tokens.length===1;
  const busy = !result && !failure;
  const changed = draft.dir!==query.dir || draft.field!==query.field || draft.value.trim()!==query.value;
  const start = (settings:Query) => {
    setFailure(null); setResult(null); setQuery(settings); setDraft(settings);
    setHistory(firstPage()); retry(x=>x+1);
  };
  useEffect(()=>{
    const controller = new AbortController();
    let active=true;
    const timer = window.setTimeout(()=>controller.abort(),15000);
    const params = {dir:query.dir,limit:24,cursor:cursor || undefined,
      ...(query.value ? {[query.field]:query.value} : {})};
    setFailure(null);setResult(null);
    async function read(){
      try {
        const data=await cursorPage(params,{signal:controller.signal});
        if(!active)return;
        if(data.nextCursor && history.tokens.includes(data.nextCursor))throw Error('Repeated continuation');
        setResult({rows:data.rows.map(row=>mapRow(row as RegistryRow)),next:data.nextCursor});
        panel.current?.scrollTo({top:0});
      } catch (error) {
        if (!active) return;
        if (!isPlatformClientError(error)) {setFailure('offline');return;}
        if (error.status===429) {
          const seconds=(error.details as {retry_after_seconds?:number}|undefined)?.retry_after_seconds ?? 60;
          setWait(seconds);setBlockedUntil(Date.now()+seconds*1000);
        }
        setFailure(error.status===409?'expired':error.status===429?'limited':error.status===400?'invalid':'offline');
      }
      finally { window.clearTimeout(timer); }
    }
    void read();
    return ()=>{active=false;controller.abort();window.clearTimeout(timer);};
  },[query,cursor,attempt]);
  const message = failure==='expired'?tx('The registry changed or this page expired. Start again to see current records.','فهرست تغییر کرده یا این صفحه منقضی شده است. از ابتدا شروع کنید.'):
    failure==='limited'?tx('Request limit reached.','به حد مجاز درخواست رسیدید.'):
    failure==='invalid'?tx('Check the filter and try a shorter value.','مقدار کوتاه‌تری برای فیلتر وارد کنید.'):
    tx('Live paging is unavailable. You can still use the search view.','فهرست موقتاً در دسترس نیست. از بخش جست‌وجو استفاده کنید.');
  return <div ref={panel} className="thin-scroll min-h-0 space-y-3 lg:flex-1 lg:overflow-y-auto">
    <form className="panel flex flex-wrap items-end gap-2 p-3" onSubmit={e=>{e.preventDefault();if(!busy&&!wait)start({...draft,value:draft.value.trim()})}}>
      <label className="text-sm">{tx('Filter by','فیلتر بر اساس')}
        <select className={inputCls} value={draft.field} onChange={e=>setDraft({...draft,field:e.target.value as Query['field'],value:''})}>
          <option value="breed">{tx('Breed','نژاد')}</option><option value="sex">{tx('Sex','جنسیت')}</option><option value="color">{tx('Coat color','رنگ اسب')}</option>
        </select>
      </label>
      <label className="min-w-36 flex-1 text-sm">{tx('Exact registry value','مقدار دقیق ثبت‌شده')}
        <input className={inputCls} dir="auto" maxLength={64} placeholder={tx('All records','همه پرونده‌ها')} value={draft.value} onChange={e=>setDraft({...draft,value:e.target.value})}/>
      </label>
      <label className="text-sm">{tx('Record ID','شناسه پرونده')}
        <select className={inputCls} value={draft.dir} onChange={e=>setDraft({...draft,dir:e.target.value as Query['dir']})}>
          <option value="asc">{tx('Lowest first','صعودی')}</option><option value="desc">{tx('Highest first','نزولی')}</option>
        </select>
      </label>
      <button type="submit" disabled={busy || wait>0} className="btn-gold min-h-11 rounded-xl px-4">{tx('Apply','اعمال')}</button>
      <button type="button" disabled={busy || wait>0} className={control} onClick={()=>start(initial)}>{tx('Clear','پاک کردن')}</button>
    </form>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div role="status" aria-live="polite" className="text-sm">
        {busy ? tx('Loading records…','در حال بارگذاری…') : result && <>{tx('Page','صفحه')} {n(history.page)} · {n(result.rows.length)} {tx('records on this page','پرونده در این صفحه')}{query.value && <> · <bdi>{query.value}</bdi></>}{!result.next && result.rows.length>0 && <> · {tx('Last page','آخرین صفحه')}</>}</>}
      </div>
      <div className="flex gap-2">
        <button className={control} disabled={busy || history.page===1 || changed || !!failure} onClick={()=>{setResult(null);setHistory(h=>boundary?firstPage():previousPage(h))}}>{boundary?tx('First page','صفحه اول'):tx('Previous','قبلی')}</button>
        <button className={control} disabled={!result?.next || changed} onClick={()=>{if(result?.next){setResult(null);setHistory(h=>nextPage(h,result.next!))}}}>{tx('Next','بعدی')}</button>
      </div>
    </div>
    <p className="text-xs text-fg-navy-500">{tx('Enter the exact value stored in the registry; leave blank for all records. No total is calculated.','مقدار دقیق ثبت‌شده را وارد کنید؛ برای مرور همه اسب‌ها، کادر را خالی بگذارید. تعداد کل محاسبه نمی‌شود.')}</p>
    {changed && <p className="text-sm">{tx('Apply changes to update the results.','برای به‌روزرسانی نتایج، تغییرات را اعمال کنید.')}</p>}
    {failure && <div role="alert" className="panel space-y-2 p-4"><p>{message}</p>
      <button className={control} disabled={wait>0} onClick={()=>failure==='expired'?start(query):retry(x=>x+1)}>{wait>0?tx(`Try again in ${n(wait)}s`,`${n(wait)} ثانیه تا تلاش دوباره`):failure==='expired'?tx('Start again','شروع مجدد'):tx('Try again','تلاش دوباره')}</button></div>}
    {result && (result.rows.length ? <PublicRecordList rows={result.rows}/> : <p role="status">{tx('No public records match this filter.','هیچ پرونده عمومی با این فیلتر یافت نشد.')}</p>)}
  </div>;
}
