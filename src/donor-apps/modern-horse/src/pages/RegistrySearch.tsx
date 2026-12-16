import { useState } from 'react';
import { ArrowRight, FileCheck2, Search } from 'lucide-react';
import { useI18n } from '../i18n';
import { useLiveSearch } from '../live';
import { sexDisplay, type Horse } from '../data';
import './workspace.css';

export function PublicRecordList({rows}:{rows:Horse[]}) {
  const {tx,tr}=useI18n();
  return <div className="mh-results">{rows.map(h=><a href={`#/horses/${h.id}`} className="mh-record" key={h.id}><span className="mh-icon"><FileCheck2 size={22} aria-hidden="true"/></span><span className="mh-record-text"><strong>{tr(h.name)}</strong><small>{tr(h.breed)} · {tr(sexDisplay(h))}</small>{h.regId&&<small>{tx('Registration no.','شماره ثبت')}: <bdi>{h.regId}</bdi></small>}{h.owner.en!=='—'&&<small>{tx('Owner','مالک')}: {tr(h.owner)}</small>}</span><ArrowRight className="mh-arrow" size={18} aria-hidden="true"/></a>)}</div>;
}

/** Explicit submit, never a full-registry preview or per-keystroke network search. */
export function RegistrySearch({initial}:{initial:string}) {
  const {tx,n}=useI18n();const [draft,setDraft]=useState(initial);const [term,setTerm]=useState(initial.trim());const [retry,setRetry]=useState(0);
  const result=useLiveSearch(term,retry);const invalid=term.length===1;
  return <div className="mh-workspace thin-scroll lg:flex-1 lg:overflow-y-auto">
    <section className="panel p-4 sm:p-5"><form className="mh-search" onSubmit={e=>{e.preventDefault();const next=draft.trim();if(next===term){if(result.failed)setRetry(v=>v+1);}else setTerm(next);}}><label htmlFor="mh-registry-search">{tx('Horse name or registration number','نام اسب یا شماره ثبت')}</label><div className="mh-search-line"><Search size={20} aria-hidden="true"/><input id="mh-registry-search" dir="auto" value={draft} onChange={e=>setDraft(e.target.value)} maxLength={300} placeholder={tx('Enter at least two characters','دست‌کم دو نویسه وارد کنید')}/><button className="mh-primary" disabled={result.loading} type="submit">{tx('Search','جست‌وجو')}</button></div></form><div className="mh-actions"><a className="mh-secondary" href="#/horses?browse=pages">{tx('Browse & filter all records','مرور و فیلتر فهرست اسب‌ها')}</a><a className="mh-secondary" href="#/horses?browse=preview">{tx('Advanced preview','پیش‌نمایش با فیلترهای بیشتر')}</a></div></section>
    <section aria-live="polite" aria-busy={result.loading}>
      {!term&&<p>{tx('Enter a name or number to search public records.','برای جست‌وجو در پرونده‌های عمومی، نام اسب یا شماره ثبت را وارد کنید.')}</p>}
      {invalid&&<p>{tx('Enter at least two characters.','دست‌کم دو نویسه وارد کنید.')}</p>}
      {result.loading&&<p role="status">{tx('Searching…','در حال جست‌وجو…')}</p>}
      {result.failed&&<div role="alert" className="panel p-4"><p>{result.reason==='quota'?tx('Too many requests. Please wait before trying again.','تعداد درخواست‌ها زیاد است. کمی بعد دوباره تلاش کنید.'):result.reason==='input'?tx('Use a shorter search term.','عبارت کوتاه‌تری برای جست‌وجو وارد کنید.'):tx('Search is temporarily unavailable.','جست‌وجو موقتاً در دسترس نیست.')}</p><button className="mh-secondary mt-2" onClick={()=>setRetry(v=>v+1)}>{tx('Try again','تلاش دوباره')}</button></div>}
      {result.rows!==null&&<><h2 className="mb-2 text-base font-semibold">{n(result.rows.length)} {tx('results shown','نتیجه نمایش داده شد')}</h2>{result.rows.length?<PublicRecordList rows={result.rows}/>:<p>{tx('No matching public records. Try a different spelling or registration number.','پرونده‌ای پیدا نشد. املای دیگری از نام یا شماره ثبت را امتحان کنید.')}</p>}<p className="mt-3 text-xs text-fg-navy-500">{tx('Search results are limited; this is not a registry-wide count.','تعداد نتایج محدود است و آمار کل اسب‌های ثبت‌شده نیست.')}</p></>}
    </section>
  </div>;
}
