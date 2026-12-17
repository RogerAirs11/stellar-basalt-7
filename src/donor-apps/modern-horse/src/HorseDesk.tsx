import {useEffect,useState} from 'react';
import {useI18n} from './i18n';
import {HeritageBreedingPanel,HeritageClaimPanel} from '../../../web/heritage/HorseCapabilityPanels';
import type {HorseRecord,PlatformClient,PlatformUser,PlatformPermission,PlatformMetaResponse} from '../../../contracts/platform';

type Props={id:number;pairing:boolean;platform:PlatformClient;user:PlatformUser|null;permissions:PlatformPermission[];platformMeta:PlatformMetaResponse|null;navigate:(path:string)=>void};
export default function HorseDesk({id,pairing,...props}:Props){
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
  {pairing?<HeritageBreedingPanel horse={horse} {...props}/>:<HeritageClaimPanel horse={horse} {...props}/>}
 </section>;
}
