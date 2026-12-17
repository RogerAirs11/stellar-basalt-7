import {useEffect,useState} from 'react';
import type {PlatformClient,RacingRacesResponse,RacingRaceDetailResponse} from '../../../contracts/platform';
import {useI18n} from './i18n';

export default function RaceArchive({platform,raceId}:{platform:PlatformClient;raceId?:string}){
 const {tx,n}=useI18n();
 const [page,changePage]=useState(0);
 const [retry,refresh]=useState(0);
 const [data,set]=useState<RacingRacesResponse|RacingRaceDetailResponse|null>();
 useEffect(()=>{
  const abort=new AbortController();const signal=abort.signal;
  const racing=platform.modules.racing;
  const read=raceId?racing.race(raceId,{signal}):racing.races({offset:page*20,limit:20},{signal});
  set(undefined);
  read.then(value=>{
   if(signal.aborted)return;
   if('race' in value&&value.race.race_id!==raceId)throw Error('Mismatched race');
   set(value);
  }).catch(()=>{if(!signal.aborted)set(null)});
  return ()=>abort.abort();
 },[platform,raceId,page,retry]);
 return <section className="panel space-y-3" data-surface="race-archive">
  <h1>{tx('Racing archive','آرشیو اسب‌دوانی')}</h1>
  <p>{tx('Asb Davani · Imported results, not independently verified. Horse links require a recorded registry ID, never a name match.','اسب‌دوانی · نتایج واردشده و تأییدنشده. پیوند اسب فقط بر اساس شناسه ثبت است، نه شباهت نام.')}</p>
  {raceId&&<a href="#/sport/sources" className="underline">{tx('All races','همه کورس‌ها')}</a>}
  {data===undefined?<p role="status">{tx('Loading…','بارگذاری…')}</p>:!data?<button onClick={()=>refresh(v=>v+1)}>{tx('Archive unavailable. Retry','آرشیو در دسترس نیست. تلاش مجدد')}</button>:'races' in data?<>
    {!data.races.length&&<p role="status">{tx('No races returned.','کورسی یافت نشد.')}</p>}
    {data.races.map(r=><a key={r.race_id} className="block rounded-xl border border-line p-3" href={`#/sport/sources/${encodeURIComponent(r.race_id)}`}><strong dir="auto">{r.race_name||r.plan_name||r.race_id}</strong> · <bdi>{[r.location,r.week_date?.slice(0,10),r.distance_m&&`${n(r.distance_m)} m`].filter(Boolean).join(' · ')}</bdi></a>)}
    <nav className="flex items-center gap-3"><button disabled={!page} onClick={()=>changePage(page-1)}>{tx('Previous','قبلی')}</button><span>{n(page+1)} / {n(Math.max(1,Math.ceil(data.total/20)))}</span><button disabled={(page+1)*20>=data.total} onClick={()=>changePage(page+1)}>{tx('Next','بعدی')}</button></nav>
   </>:<>
    <h2 dir="auto">{data.race.race_name||data.race.plan_name||raceId}</h2>
    {!data.results.length?<p>{tx('No published results.','نتیجه‌ای منتشر نشده است.')}</p>:<table className="w-full text-start"><thead><tr>{[tx('Place','مقام'),tx('Horse','اسب'),tx('Rider','سوارکار'),tx('Seconds','ثانیه')].map(v=><th key={v}>{v}</th>)}</tr></thead><tbody>{data.results.map(r=><tr key={r.racehorse_id}>
     <td>{r.rank&&r.rank>0?n(r.rank):'—'}</td><td dir="auto">{r.registry_horse_id&&/^[1-9]\d*$/.test(r.registry_horse_id)?<a href={`#/horses/${r.registry_horse_id}`} className="underline">{r.horse_name||`#${r.registry_horse_id}`}</a>:r.horse_name||'—'}</td><td dir="auto">{r.rider_name||'—'}</td><td>{r.time_s==null?'—':n(r.time_s,2)}</td>
    </tr>)}</tbody></table>}
   </>}
 </section>;
}
