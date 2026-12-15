import {useEffect,useState} from 'react';
import {useI18n} from '../i18n';
import {hydrateMeta,statsRetrySeconds,type PlatformMeta} from '../live';

export function StatsTimestamp({meta}:{meta:PlatformMeta|null}) {
  const {tx,n,lang}=useI18n();
  const [wait,setWait]=useState(statsRetrySeconds);
  const [busy,setBusy]=useState(false);
  useEffect(()=>{
    if(meta)return;
    const refreshWait=()=>setWait(statsRetrySeconds());
    refreshWait();
    if(statsRetrySeconds()<=0)return;
    // The timer only reads local state during a cooldown; no network polling.
    const timer=setTimeout(refreshWait,1000);
    return ()=>clearTimeout(timer);
  },[meta,wait]);
  if(meta)return <p className="mt-2 text-xs" role="status">
    {tx('Public registry snapshot','آمار عمومی ثبت')} · <time dateTime={meta.generatedAt}>{new Intl.DateTimeFormat(lang==='fa'?'fa-IR':'en-GB',{dateStyle:'medium',timeStyle:'short'}).format(new Date(meta.generatedAt))}</time>
  </p>;
  async function refresh(){
    if(statsRetrySeconds()>0){setWait(statsRetrySeconds());return;}
    setBusy(true);
    try{await hydrateMeta();setWait(statsRetrySeconds());}finally{setBusy(false);}
  }
  return <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
    <span role="status">{busy?tx('Checking statistics…','در حال بررسی آمار…'):tx('No current registry totals.','آمار به‌روز در دسترس نیست.')}</span>
    <button type="button" className="min-h-11 underline" disabled={busy || wait>0} onClick={()=>void refresh()}>{tx('Refresh totals','به‌روزرسانی آمار')}</button>
    {wait>0 && !busy && <span role="status">{tx(`Wait ${n(wait)} seconds before retrying.`, `پیش از تلاش دوباره ${n(wait)} ثانیه صبر کنید.`)}</span>}
  </div>;
}
