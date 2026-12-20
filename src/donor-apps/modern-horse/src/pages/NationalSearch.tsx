import {useEffect,useState} from 'react';
import {useI18n} from '../i18n';
import {inputCls} from '../components/ui';
import type {RegistryBrowseResponse} from '../../../../contracts/platform';
import {createFetchPlatformTransport,createPlatformClient} from '../../../../frontend-kit/platformClient';

const client=createPlatformClient({transport:createFetchPlatformTransport((url,init)=>fetch(url,{...init,cache:'no-store',credentials:'omit'}))});
const digits=(s:string)=>s.replace(/[۰-۹٠-٩]/g,c=>String(c.charCodeAt(0)%16));
const BREED_OPTIONS:[string,string,string][]=[
 ['Arabian','Arabian','عرب'],
 ['Part Bred','Part Bred','پارت‌برد (دوخون)'],
 ['Thoroughbred','Thoroughbred','تروبرد'],
 ['Turkoman','Turkoman','ترکمن'],
 ['Sport Horses','Sport Horses','اسب ورزشی'],
 ['Kurdish','Kurdish','کرد'],
 ['Persian Plateau','Persian Plateau','فلات ایران'],
 ['Caspian','Caspian','خزری'],
 ['Darehshouri','Darehshouri','دره‌شوری'],
 ['Friesian','Friesian','فریزین'],
 ['legally Imported','Legally Imported','وارداتی قانونی'],
];
const SEX_OPTIONS:[string,string,string][]=[
 ['Filly','Filly','مادیان (جوان)'],
 ['Colt','Colt','نریان (جوان)'],
 ['Mare','Mare','مادیان'],
 ['Stallion','Stallion','نریان'],
 ['Geld.','Gelding','اخته'],
];
const BREED_FA=Object.fromEntries(BREED_OPTIONS.map(([v,,fa])=>[v.toLowerCase(),fa]));
const BREED_EN=Object.fromEntries(BREED_OPTIONS.map(([v,en])=>[v.toLowerCase(),en]));
const SEX_FA=Object.fromEntries(SEX_OPTIONS.map(([v,,fa])=>[v.toLowerCase(),fa]));
const SEX_EN=Object.fromEntries(SEX_OPTIONS.map(([v,en])=>[v.toLowerCase(),en]));
const JUNK_VALS=new Set(['convert fanava','convertfromexcell','unknown','null','n/a','na','-']);
function fmtBreed(raw:string|null|undefined,lang:string){
 const t=(raw||'').trim();if(!t)return '';
 const k=t.toLowerCase();if(JUNK_VALS.has(k))return lang==='fa'?'نامشخص':'Unspecified';
 return (lang==='fa'?BREED_FA[k]:BREED_EN[k])||t;
}
function fmtSex(raw:string|null|undefined,lang:string){
 const t=(raw||'').trim();if(!t)return '';
 const k=t.toLowerCase();if(JUNK_VALS.has(k))return lang==='fa'?'نامشخص':'Unspecified';
 return (lang==='fa'?SEX_FA[k]:SEX_EN[k])||t;
}
const fields=[['name','Horse name','نام اسب'],['register','Registration number','شماره ثبت'],['id','Registry ID','شناسه سامانه'],['breed','Breed','نژاد'],['sex','Sex','جنس'],['color','Colour (exact)','رنگ (دقیق)'],['owner','Owner','مالک'],['breeder','Breeder','پرورش‌دهنده'],['sire','Sire','پدر'],['dam','Dam','مادر'],['yearFrom','Birth year from (Gregorian)','تولد از سال میلادی'],['yearTo','Birth year to (Gregorian)','تولد تا سال میلادی']] as const;
const flags=[['hasSire','Recorded sire','پدر ثبت‌شده'],['hasDam','Recorded dam','مادر ثبت‌شده'],['isSport','Sport horse','اسب ورزشی'],['isImported','Imported','وارداتی']] as const;
const button='min-h-11 rounded-xl border border-line px-4 font-semibold disabled:opacity-40';
export default function NationalSearch({query}:{query:URLSearchParams}){
 const {tx,lang,n}=useI18n();
 const params=new URLSearchParams();
 for(const [k] of [...fields,...flags]){
  let v=query.get(k)?.trim()||'';
  if(['id','yearFrom','yearTo','register'].includes(k))v=digits(v);
  if(v)params.set(k,v);
 }
 const sort=query.get('sort')||'name';
 const dir=query.get('dir')==='desc'?'desc':'asc';
 const offset=Number(query.get('offset')||0);
 const from=Number(params.get('yearFrom')),to=Number(params.get('yearTo'));
 const invalid=!Number.isSafeInteger(offset)||offset<0||offset>1000000||!['id','name','year','breed'].includes(sort)||
  ['yearFrom','yearTo'].some(k=>params.has(k)&&(!/^\d{4}$/.test(params.get(k)!)||Number(params.get(k))<1500))||
  (from&&to&&from>to)|| (params.has('id')&&!/^#?[1-9]\d{0,15}$/.test(params.get('id')!));
 params.set('sort',sort);params.set('dir',dir);params.set('lang',lang);params.set('limit','25');params.set('offset',String(offset));
 const key=params.toString();
 const [attempt,retry]=useState(0);
 const [result,set]=useState<{key:string;data:RegistryBrowseResponse|null}>();
 useEffect(()=>{
  if(invalid)return;
  const controller=new AbortController();let current=true;
  const timeout=setTimeout(()=>controller.abort(),20000);
  set(undefined);
  client.registry.browse(Object.fromEntries(new URLSearchParams(key)),{signal:controller.signal}).then(data=>{
   if(!Array.isArray(data.rows)||!Number.isSafeInteger(data.total)||data.offset!==offset||data.rows.some(r=>!Number.isSafeInteger(r.id)||r.id<=0))throw Error('Invalid page');
   if(current)set({key,data});
  }).catch(()=>{if(current)set({key,data:null})}).finally(()=>clearTimeout(timeout));
  return ()=>{current=false;clearTimeout(timeout);controller.abort()};
 },[key,invalid,offset,attempt]);
 const data=result?.key===key?result.data:undefined;
 const curBreed=params.get('breed')||'';
 const curSex=params.get('sex')||'';
 function link(start:number){const p=new URLSearchParams(query);p.set('offset',String(start));return '#/horses/advanced?'+p}
 return <div className="thin-scroll h-full overflow-auto p-3 sm:p-5" key={key}>
  <div className="mx-auto max-w-6xl space-y-4">
   <a className="text-sm underline" href="#/horses">{tx('Return to quick search','بازگشت به جست‌وجوی سریع')}</a>
   <h1 className="font-display text-2xl font-bold">{tx('National registry search','جست‌وجوی سراسری اسب‌ها')}</h1>
   <p className="text-sm">{tx('Filters apply to the full public registry. Use public information only. Search terms appear in the page address.','فیلترها بر همه سوابق عمومی اعمال می‌شوند. فقط اطلاعات عمومی وارد کنید؛ عبارت‌ها در نشانی صفحه نمایش داده می‌شوند.')}</p>
   <form className="panel grid grid-cols-2 gap-3 p-4 sm:grid-cols-3 lg:grid-cols-4" onSubmit={e=>{
    e.preventDefault();const next=new URLSearchParams();new FormData(e.currentTarget).forEach((v,k)=>{if(String(v).trim())next.set(k,String(v).trim())});
    const hash='#/horses/advanced?'+next;if(location.hash===hash)retry(i=>i+1);else location.hash=hash;
   }}>
    {fields.map(([k,en,fa])=>{
     if(k==='breed')return <label key={k} className="min-w-0 text-sm">{tx(en,fa)}<select className={inputCls} name="breed" defaultValue={curBreed}>
      <option value="">{tx('All breeds','همه نژادها')}</option>
      {BREED_OPTIONS.map(([v,ben,bfa])=><option key={v} value={v}>{lang==='fa'?bfa:ben}</option>)}
      {curBreed&&!BREED_OPTIONS.some(([v])=>v.toLowerCase()===curBreed.toLowerCase())&&<option value={curBreed}>{curBreed}</option>}
     </select></label>;
     if(k==='sex')return <label key={k} className="min-w-0 text-sm">{tx(en,fa)}<select className={inputCls} name="sex" defaultValue={curSex}>
      <option value="">{tx('All sexes','همه جنس‌ها')}</option>
      {SEX_OPTIONS.map(([v,sen,sfa])=><option key={v} value={v}>{lang==='fa'?sfa:sen}</option>)}
      {curSex&&!SEX_OPTIONS.some(([v])=>v.toLowerCase()===curSex.toLowerCase())&&<option value={curSex}>{curSex}</option>}
     </select></label>;
     return <label key={k} className="min-w-0 text-sm">{tx(en,fa)}<input className={inputCls} name={k} maxLength={120} dir="auto" defaultValue={params.get(k)||''}/></label>;
    })}
    {flags.map(([k,en,fa])=><label key={k} className="flex items-center gap-2 text-sm"><input type="checkbox" name={k} value="1" defaultChecked={params.get(k)==='1'}/>{tx(en,fa)}</label>)}
    <label>{tx('Sort by','مرتب‌سازی')}<select className={inputCls} name="sort" defaultValue={sort}><option value="name">{tx('Name','نام')}</option><option value="year">{tx('Birth year','سال تولد')}</option><option value="breed">{tx('Breed','نژاد')}</option><option value="id">ID</option></select></label>
    <label>{tx('Direction','ترتیب')}<select className={inputCls} name="dir" defaultValue={dir}><option value="asc">{tx('Ascending','صعودی')}</option><option value="desc">{tx('Descending','نزولی')}</option></select></label>
    <button className="btn-gold min-h-11 rounded-xl font-bold">{tx('Search all records','جست‌وجوی سراسری')}</button>
    <button className={button} type="reset" onClick={()=>{location.hash='/horses/advanced'}}>{tx('Reset','پاک کردن')}</button>
   </form>
   {invalid?<p role="alert">{tx('Check the ID and Gregorian birth years (1500 onward, earliest first).','شناسه و بازه سال‌های میلادی را بررسی کنید (از ۱۵۰۰، به ترتیب صعودی).')}</p>:data===undefined?<p role="status">{tx('Searching…','در حال جست‌وجو…')}</p>:!data?<button className={button} onClick={()=>retry(i=>i+1)}>{tx('Registry unavailable. Retry','سامانه در دسترس نیست. تلاش دوباره')}</button>:<>
    <div className="flex flex-wrap items-center justify-between gap-2" role="status"><strong>{data.rows.length?`${n(offset+1)}–${n(offset+data.rows.length)} / ${n(data.total)}`:tx('No public records on this page','در این صفحه سابقه عمومی وجود ندارد')}</strong>
    {data.previousOffset!==null&&<a className={button} href={link(data.previousOffset)}>{tx('Previous','قبلی')}</a>}
    {data.nextOffset!==null&&<a className={button} href={link(data.nextOffset)}>{tx('Next','بعدی')}</a>}</div>
    <ul className="panel divide-y divide-line">{data.rows.map(r=><li key={r.id}><a className="flex flex-wrap justify-between gap-2 p-4 hover:bg-surface-2" href={`#/horses/${r.id}`}>
    <strong dir="auto">{(lang==='fa'?r.name_native:r.name_latin)||r.name_native||r.name_latin||'—'} <bdi>#{r.id}</bdi></strong>
    <span dir="auto">{[fmtBreed(r.breed_desc,lang),fmtSex(r.sex_desc,lang),r.birth_year,r.register_no].filter(Boolean).join(' · ')}</span></a></li>)}</ul>
   </>}
  </div>
 </div>;}
