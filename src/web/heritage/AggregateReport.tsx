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
 return data?<CoverageReport data={data}/>:<button type="button" onClick={()=>retry(x=>x+1)}>{uiText(locale,'Current public snapshot unavailable. Retry','گزارش عمومی به‌روز در دسترس نیست. تلاش مجدد')}</button>;
}
