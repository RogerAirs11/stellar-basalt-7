import {useEffect,useState} from 'react';
import {useI18n} from '../i18n';
import {publicEvidenceModel,type EvidenceKind} from '../publicEvidenceModel';

type State = {phase:'loading'} | {phase:'failed'} | ({phase:'ready'} & ReturnType<typeof publicEvidenceModel>);
export function PublicEvidence({id,kind}:{id:string;kind:EvidenceKind}) {
  const {lang}=useI18n();
  return <EvidencePanel key={`${id}:${kind}:${lang}`} id={id} kind={kind}/>;
}
function EvidencePanel({id,kind}:{id:string;kind:EvidenceKind}) {
  const {tx,lang}=useI18n();
  const [attempt,retry]=useState(0);
  const [state,set]=useState<State>({phase:'loading'});
  const gen=kind==='genetics';
  useEffect(()=>{
    const controller=new AbortController();
    let current=true;
    const timer=window.setTimeout(()=>controller.abort(),15000);
    set({phase:'loading'});
    async function read(){
      try{
        const response=await fetch(`/api/horses/${encodeURIComponent(id)}/${kind}`,{
          credentials:'omit',cache:'no-store',signal:controller.signal,headers:{accept:'application/json'},
        });
        if(!response.ok)throw Error('Unavailable');
        const body=await response.json();
        if(current)set({phase:'ready',...publicEvidenceModel(body,id,kind,lang==='fa')});
      }catch{if(current)set({phase:'failed'});}
      finally{window.clearTimeout(timer);}
    }
    void read();
    return ()=>{current=false;controller.abort();window.clearTimeout(timer);};
  },[id,kind,attempt,lang]);
  const labels:Record<string,string>={
    horse_identity:tx('Horse identity','هویت اسب'), genetic_test:tx('Genetic test','آزمایش ژنتیکی'),
    competition_result:tx('Competition result','نتیجه مسابقه'),media:tx('Media','رسانه'),
    active:tx('Active record','سابقه فعال'),revoked:tx('Revoked','لغوشده'),expired:tx('Expired','منقضی'),
    superseded:tx('Superseded','جایگزین‌شده'),issuer_inactive:tx('Issuer inactive','صادرکننده غیرفعال'),
    issuer_suspended:tx('Issuer suspended','صادرکننده تعلیق شده'),issuer_retired:tx('Issuer retired','صادرکننده بازنشسته'),
    invalid_dates:tx('Invalid dates','تاریخ نامعتبر'),unknown:tx('Status unknown','وضعیت نامشخص'),
    diversity:tx('Diversity','تنوع ژنتیکی'),other:tx('Other','سایر'),
    coat_color:tx('Coat color','رنگ پوشش'), disease:tx('Disease assay','آزمایش بیماری'),
    parentage:tx('Parentage','نسب'), not_yet_valid:tx('Not yet valid','هنوز معتبر نیست'),
  };
  const label=(key:string)=>Object.prototype.hasOwnProperty.call(labels,key)?labels[key]:key.replace(/_/g,' ');
  return <section className="panel space-y-3 p-3" aria-busy={state.phase==='loading'} data-evidence-state={state.phase}>
    <h2 className="text-base font-bold">{gen?tx('Public genetic tests','آزمایش‌های ژنتیکی عمومی'):tx('Public issuer attestations','گواهی‌های عمومی صادرکنندگان')}</h2>
    <p className="text-sm text-fg-navy-600">{gen
      ?tx('Recorded results only. STR and SNP tests serve different purposes. An STR result is not a coat-color prediction or a clinical diagnosis.','فقط نتایج ثبت‌شده نمایش داده می‌شوند. آزمایش‌های STR و SNP کاربردهای متفاوت دارند. نتیجه STR پیش‌بینی رنگ پوشش یا تشخیص بالینی نیست.')
      :tx('Each entry applies only to its stated record. Details of the evidence are restricted. An active record does not certify the entire pedigree.','هر گواهی فقط به سابقه مشخص‌شده مربوط است. جزئیات شواهد محدود است. فعال بودن یک سابقه به معنای تأیید کل تبار نیست.')}</p>
    <div role="status">{state.phase==='loading' ? tx('Loading…','در حال دریافت…') : state.phase==='failed' ? <>
      <p>{tx('The registry could not be read. This does not mean there are no records.','دریافت داده ممکن نشد؛ این به معنی نبودن سابقه نیست.')}</p>
      <button className="mt-2 min-h-11 rounded border px-3" onClick={()=>retry(i=>i+1)}>{tx('Try again','تلاش دوباره')}</button>
    </> : !state.items.length ? tx('No public records returned.','هیچ سابقه عمومی بازگردانده نشد.') : null}</div>
    {state.phase==='ready' && <>
      <ul className="divide-y divide-line">{state.items.map((item,i)=><li className="space-y-1 py-3 text-sm" key={item.ref||i}>
        <div className="flex flex-wrap items-center gap-2"><b dir="auto">{item.title}</b>
          {item.status && <span className="rounded border border-line px-2 py-1 text-xs">{label(item.status)}</span>}
        </div>
        <p>{label(item.category)}{item.result && <> · <bdi>{item.result}</bdi></>}</p>
        {item.issued && <p>{gen?tx('Tested','تاریخ آزمایش'):tx('Issued','تاریخ صدور')}: <bdi>{item.issued}</bdi></p>}
        {item.expires && <p>{tx('Expiry','انقضا')}: <bdi>{item.expires}</bdi></p>}
        {item.ref && <p className="break-all text-xs">{tx('Reference','شناسه گواهی')}: <bdi>{item.ref}</bdi></p>}
      </li>)}</ul>
      {state.more && <p>{tx('More records exist.','رکوردهای بیشتری موجود است.')}</p>}
    </>}
  </section>;
}
