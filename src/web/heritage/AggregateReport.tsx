import React,{useState,useEffect} from 'react';
import type {PlatformClient,RegistryAnalyticsResponse} from '../../contracts/platform';
import {aggregateReport} from '../../frontend-kit/aggregateReport';
import {useI18n} from '../i18n';
import {uiText} from '../../shared/uiLocale';

export function CoverageReport({data}:{data:RegistryAnalyticsResponse}){
 const {locale,n}=useI18n();const L=(en:string,fa:string)=>uiText(locale,en,fa);
 const report=aggregateReport(data);
 const labels={registration:L('Registration number','شماره ثبت'),birthYear:L('Birth year','سال تولد'),breed:L('Breed','نژاد'),sex:L('Sex','جنسیت'),bothParents:L('Both parents','هر دو والد'),anyParent:L('At least one parent','حداقل یک والد'),nativeName:L('Native name','نام بومی')};
 if(!report)return <p role="status">{L('No eligible aggregate snapshot.','گزارش تجمیعی واجد شرایط موجود نیست.')}</p>;
 function download(){
  const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));
  const link=document.createElement('a');link.href=url;link.download='registry-coverage.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
 }
 return <section className="stats-card panel p-4" data-surface="aggregate-coverage">
  <h2>{L('Registry coverage','پوشش اطلاعات ثبت‌شده')}</h2>
  <p>{L('Registry records, not a national census. Coverage measures field presence, not verification.','این آمار مربوط به پرونده‌های ثبت‌شده است، نه سرشماری ملی. پوشش به معنای وجود داده است، نه تأیید آن.')}</p>
  <p>{L('Snapshot (UTC)','زمان گزارش (UTC)')}: <bdi>{report.snapshotUTC}</bdi> · {L('Records','پرونده‌ها')}: {n(report.total)}</p>
  <p>{L('Fields are omitted when unavailable or when fewer than ten records have or lack a value.','اگر داده موجود نباشد یا تعداد پرونده‌های دارای مقدار یا فاقد آن کمتر از ده باشد، فیلد نمایش داده نمی‌شود.')}</p>
  {report.coverage.map(row=><div key={row.field} style={{marginBlock:14}}><strong>{labels[row.field]}</strong> · {n(row.count)} / {n(report.total)} · <bdi>{n(row.percent)}%</bdi><progress style={{width:'100%',display:'block'}} max={report.total} value={row.count}/></div>)}
  <button className="btn-gold rounded-xl px-4 py-3" type="button" onClick={download}>{L('Download aggregate JSON','دریافت گزارش تجمیعی JSON')}</button>
 </section>;
}
export default function AggregatePage({platform}:{platform:PlatformClient}){
 const {locale}=useI18n();const [data,set]=useState<RegistryAnalyticsResponse|null>();const [attempt,retry]=useState(0);
 useEffect(()=>{
  const request=new AbortController();let active=true;set(undefined);
  const timer=setTimeout(()=>request.abort(),18000);
  platform.analytics.registry({signal:request.signal}).then(value=>{if(active)set(value)}).catch(()=>{if(active)set(null)}).finally(()=>clearTimeout(timer));
  return ()=>{active=false;clearTimeout(timer);request.abort()};
 },[platform,attempt]);
 if(data===undefined)return <p role="status">{uiText(locale,'Loading coverage…','در حال دریافت گزارش…')}</p>;
 return data?<CoverageReport data={data}/>:<><PublicCounters platform={platform}/><button type="button" onClick={()=>retry(x=>x+1)}>{uiText(locale,'Current public snapshot unavailable. Retry','گزارش عمومی به‌روز در دسترس نیست. تلاش مجدد')}</button></>;
}

// The detailed analytical snapshot may be withheld. Use only separately
// approved public counters; never reconstruct rankings from partial lists.
export function PublicCounters({platform}:{platform:PlatformClient}){
 const {locale,n}=useI18n();const L=(en:string,fa:string)=>uiText(locale,en,fa);
 const [summary,update]=useState<{source:string;total:number;parents:number;dna:number}|null>();
 const [quality,issues]=useState<import('../../contracts/platform').QualitySummaryResponse|null>();
 useEffect(()=>{
  let active=true;const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),16000);
  const signal=controller.signal;
  void Promise.allSettled([
   Promise.resolve().then(()=>platform.meta({signal})).then(m=>{
    const {horses:total,horsesWithBothParents:parents,horsesWithDnaData:dna}=m.stats;
    if(!['public-meta','live-public-sql'].includes(m.statsSource??'')||![total,parents,dna].every(x=>Number.isSafeInteger(x)&&x>=0&&x<=total)||total<20)throw Error();
    if(active)update({source:m.statsSource!,total,parents,dna});
   }).catch(()=>{if(active)update(null)}),
   Promise.resolve().then(()=>platform.quality.summary({signal})).then(q=>{
    if(q.summarySource!=='live-public-sql'||!Number.isSafeInteger(q.openIssues)||q.openIssues<0||!Array.isArray(q.topIssueCodes))throw Error();
    if(active)issues(q);
   }).catch(()=>{if(active)issues(null)})
  ]).finally(()=>clearTimeout(timer));
  return ()=>{active=false;controller.abort();clearTimeout(timer)};
 },[platform]);
 const labels=new Map([
  ['BIRTH_DATE_YEAR_MISMATCH',L('Birth date and year disagree','ناسازگاری تاریخ و سال تولد')],
  ['PARENT_YEAR_CONFLICT',L('Parent and offspring chronology','ناسازگاری سن والد و فرزند')],
  ['BIRTH_YEAR_OUTLIER',L('Unusual birth year','سال تولد نامتعارف')],
  ['SEX_ROLE_DAM_MALE',L('Recorded sex conflicts with dam role','تعارض جنسیت با نقش مادر')],
  ['SEX_ROLE_SIRE_FEMALE',L('Recorded sex conflicts with sire role','تعارض جنسیت با نقش پدر')]
 ]);
 if(!summary&&!quality)return null;
 return <section data-surface="public-registry-counters" className="stats-card panel p-4">
  <h2>{L('Public registry indicators','شاخص‌های عمومی سامانه')}</h2>
  <p>{L('Separate public summaries, not the full analytics snapshot or a national census.','خلاصه‌های عمومی جداگانه؛ نه گزارش تحلیلی کامل یا سرشماری ملی.')}</p>
  {summary&&<><h3>{summary.source==='public-meta'?L('Published registry totals','آمار منتشرشده سامانه'):L('Live public totals','آمار عمومی لحظه‌ای')} · {n(summary.total)}</h3>
   {[[L('Both parents recorded','ثبت هر دو والد'),summary.parents],[L('DNA data present, not proof of parentage','وجود داده DNA، نه اثبات والدین'),summary.dna]].map(([label,count])=>typeof count==='number'&&count>=10&&summary.total-count>=10?<p key={label}>{label}: {n(count)} / {n(summary.total)} <progress style={{width:'100%',display:'block'}} max={summary.total} value={count}/></p>:null)}
  </>}
  {quality&&quality.openIssues>=10&&<><h3>{L('Open data checks','بررسی‌های باز داده‌ها')} · {n(quality.openIssues)}</h3>
   <p>{L('Flags are not distinct horses or confirmed errors. Check source records before any correction.','تعداد هشدارها برابر با تعداد اسب‌ها یا خطاهای قطعی نیست. پیش از اصلاح منبع را بررسی کنید.')}</p>
   <ul>{quality.topIssueCodes.filter(r=>labels.has(r.value)&&Number.isSafeInteger(r.count)&&r.count>=10&&quality.openIssues-r.count>=10).map(r=><li key={r.value}>{labels.get(r.value)}: {n(r.count)}</li>)}</ul>
  </>}
 </section>;
}
