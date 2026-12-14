import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../i18n';
import { go } from '../lib';
import { mapRow, type RegistryRow } from '../live';
import { HorseList } from '../components/HorseViews';
import { inputCls } from '../components/ui';
import type { Horse } from '../data';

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
  const [history,setHistory] = useState(['']);
  const [attempt,retry] = useState(0);
  const [result,setResult] = useState<Result|null>(null);
  const [failure,setFailure] = useState<Failure|null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const cursor = history[history.length-1];
  const busy = !result && !failure;
  const changed = draft.dir!==query.dir || draft.field!==query.field || draft.value.trim()!==query.value;
  const start = (settings:Query) => {
    setFailure(null); setResult(null); setQuery(settings); setDraft(settings);
    setHistory(['']); retry(x=>x+1);
  };
  useEffect(()=>{
    const controller = new AbortController();
    let active=true;
    const timer = window.setTimeout(()=>controller.abort(),15000);
    const params = new URLSearchParams({pageMode:'cursor-v1',sort:'id',dir:query.dir,limit:'24'});
    if (cursor) params.set('cursor',cursor);
    if (query.value) params.set(query.field,query.value);
    setFailure(null);setResult(null);
    async function read(){
      try {
        const res=await fetch('/api/horses?'+params,{signal:controller.signal,cache:'no-store',headers:{accept:'application/json'}});
        if (!active) return;
        if (!res.ok) {
          setFailure(res.status===409?'expired':res.status===429?'limited':res.status===400?'invalid':'offline');
          return;
        }
        const data=await res.json() as {pageMode:string;rows:RegistryRow[];nextCursor:string|null;hasMore:boolean;dataRevision:number};
        if(!active)return;
        if(data.pageMode!=='cursor-v1'||!Array.isArray(data.rows)||data.rows.length>24||
           !Number.isSafeInteger(data.dataRevision)||typeof data.hasMore!=='boolean'||
           (data.hasMore ? data.rows.length!==24 || typeof data.nextCursor!=='string'|| !data.nextCursor || data.nextCursor===cursor : data.nextCursor!==null)) throw Error('Invalid page');
        setResult({rows:data.rows.map(mapRow),next:data.nextCursor});
        panel.current?.scrollTo({top:0});
      } catch { if(active)setFailure('offline'); }
      finally { window.clearTimeout(timer); }
    }
    void read();
    return ()=>{active=false;controller.abort();window.clearTimeout(timer);};
  },[query,cursor,attempt]);
  const message = failure==='expired'?tx('The registry changed or this page expired. Start again to see current records.','فهرست تغییر کرده یا این صفحه منقضی شده است. از ابتدا شروع کنید.'):
    failure==='limited'?tx('Request limit reached. Wait a minute before trying again.','به حد مجاز درخواست رسیدید. یک دقیقه صبر کنید.'):
    failure==='invalid'?tx('Check the filter and try a shorter value.','مقدار کوتاه‌تری برای فیلتر وارد کنید.'):
    tx('Live paging is unavailable. You can still use the search view.','مرور زنده در دسترس نیست. می‌توانید از بخش جستجو استفاده کنید.');
  return <div ref={panel} className="thin-scroll min-h-0 space-y-3 lg:flex-1 lg:overflow-y-auto">
    <form className="panel flex flex-wrap items-end gap-2 p-3" onSubmit={e=>{e.preventDefault();start({...draft,value:draft.value.trim()})}}>
      <label className="text-sm">{tx('Filter by','فیلتر بر اساس')}
        <select className={inputCls} value={draft.field} onChange={e=>setDraft({...draft,field:e.target.value as Query['field'],value:''})}>
          <option value="breed">{tx('Breed','نژاد')}</option><option value="sex">{tx('Sex','جنسیت')}</option><option value="color">{tx('Coat color','رنگ پوشش')}</option>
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
      <button type="submit" disabled={busy} className="btn-gold min-h-11 rounded-xl px-4">{tx('Apply','اعمال')}</button>
      <button type="button" disabled={busy} className={control} onClick={()=>start(initial)}>{tx('Clear','پاک کردن')}</button>
    </form>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div role="status" aria-live="polite" className="text-sm">
        {busy ? tx('Loading records…','در حال بارگذاری…') : result && <>{tx('Page','صفحه')} {n(history.length)} · {n(result.rows.length)} {tx('records on this page','پرونده در این صفحه')}{query.value && <> · <bdi>{query.value}</bdi></>}{!result.next && result.rows.length>0 && <> · {tx('Last page','آخرین صفحه')}</>}</>}
      </div>
      <div className="flex gap-2">
        <button className={control} disabled={busy || history.length===1 || changed || !!failure} onClick={()=>{setResult(null);setHistory(h=>h.slice(0,-1))}}>{tx('Previous','قبلی')}</button>
        <button className={control} disabled={!result?.next || changed} onClick={()=>{if(result?.next){setResult(null);setHistory(h=>[...h,result.next!])}}}>{tx('Next','بعدی')}</button>
      </div>
    </div>
    {changed && <p className="text-sm">{tx('Apply changes to update the results.','برای به‌روزرسانی نتایج، تغییرات را اعمال کنید.')}</p>}
    {failure && <div role="alert" className="panel space-y-2 p-4"><p>{message}</p>
      <button className={control} onClick={()=>failure==='expired'?start(query):retry(x=>x+1)}>{failure==='expired'?tx('Start again','شروع مجدد'):tx('Try again','تلاش دوباره')}</button></div>}
    {result && (result.rows.length ? <HorseList rows={result.rows} onPick={id=>go('/horses/'+id)}/> : <p role="status">{tx('No public records match this filter.','هیچ پرونده عمومی با این فیلتر یافت نشد.')}</p>)}
  </div>;
}
