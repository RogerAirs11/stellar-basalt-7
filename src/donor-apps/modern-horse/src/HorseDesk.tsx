import { hasStudioAccess } from '../../../frontend-kit/staffAccess';
import {lazy,useEffect,useState} from 'react';
import {useI18n} from './i18n';
import {HeritageBreedingPanel,HeritageClaimPanel} from '../../../web/heritage/HorseCapabilityPanels';
import type {HorseRecord,PlatformClient,PlatformUser,PlatformPermission,PlatformMetaResponse} from '../../../contracts/platform';

const Care=lazy(()=>import('../../../web/heritage/HorseCarePanel').then(m=>({default:m.HorseCarePanel})));
const Genetics=lazy(()=>import('../../../web/heritage/HorseModulesPanels').then(m=>({default:m.HorseGeneticsPanel})));
const Evidence=lazy(()=>import('../../../web/heritage/HorseModulesPanels').then(m=>({default:m.HorseAttestationsPanel})));
const Documents=lazy(()=>import('../../../web/heritage/HorseModulesPanels').then(m=>({default:m.HorseMediaGallery})));

type Props={id:number;section:string;platform:PlatformClient;user:PlatformUser|null;permissions:PlatformPermission[];platformMeta:PlatformMetaResponse|null;navigate:(path:string)=>void};
export default function HorseDesk({id,section,...props}:Props){
 const {tx,lang}=useI18n();
 const [horse,setHorse]=useState<HorseRecord|null>();
 const [retry,refresh]=useState(0);
 const {platform}=props;
 useEffect(()=>{
   const a=new AbortController();setHorse(undefined);
   platform.horses.get(id,{signal:a.signal}).then(result=>{
     if(!a.signal.aborted)setHorse(result.horse?.id===id?result.horse:null);
   }).catch(()=>{if(!a.signal.aborted)setHorse(null)});
   return ()=>a.abort();
 },[platform,id,retry]);
 if(horse===undefined)return <p role="status">{tx('Loading horse…','بارگذاری اسب…')}</p>;
 if(!horse)return <button onClick={()=>refresh(x=>x+1)}>{tx('Record unavailable. Retry','پرونده در دسترس نیست؛ تلاش مجدد')}</button>;
 return <section className="panel"><h1><a href={`#/horses/${id}`} className="underline" dir="auto">{(lang==='fa'?horse.name_native:horse.name_latin)||horse.name_native||horse.name_latin} <bdi>#{id}</bdi></a></h1>
  <nav className="flex flex-wrap gap-2 pb-4">{[
   ['claim',tx('Claim','درخواست مالکیت')],['care',tx('Private care','مراقبت خصوصی')],['documents',tx('Files','مدارک')],['evidence',tx('Credentials','گواهی‌ها')],['genetics',tx('Genetic reports','گزارش‌های ژنتیکی')],['pairing',tx('Pairing','آمیزش')]
  ].map(([key,title])=><a key={key} aria-current={section===key?'page':undefined} className={section===key?'bg-surface-2 font-bold':''} href={`#/dashboard/${key}/${id}`}>{title}</a>)}<a href={`#/dashboard/requests?horseId=${id}`}>{tx('Suggest correction','پیشنهاد اصلاح')}</a>{hasStudioAccess(props.permissions)&&<a href={`#/admin/horses?horseId=${id}`}>{tx('Edit in Admin Studio','ویرایش در استودیو مدیریت')}</a>}</nav>
  {section==='care'?<Care {...props} horseId={id} horseName={(lang==='fa'?horse.name_native:horse.name_latin)||horse.name_native||horse.name_latin||`#${id}`}/>:
   section==='genetics'?<Genetics {...props} horseId={id}/>:
   section==='documents'?<Documents {...props} horse={horse}/>:
   section==='evidence'?<Evidence {...props} horseId={id}/>:
   section==='pairing'?<HeritageBreedingPanel horse={horse} {...props}/>:<HeritageClaimPanel horse={horse} {...props}/>}
 </section>;
}
