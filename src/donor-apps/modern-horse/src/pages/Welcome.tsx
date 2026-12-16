import { useState } from 'react';
import { ArrowRight, FileCheck2, GitBranch, HeartHandshake, Search, Trophy, UsersRound, Store, ChartColumn, ShieldCheck } from 'lucide-react';
import { useI18n } from '../i18n';
import { Page } from '../components/Shell';
import { go } from '../lib';
import { usePlatformMeta } from '../live';
import { useAppearance } from '../appearance';
import './workspace.css';

function RegistryNumbers() {
  const { tx, n } = useI18n();
  const meta = usePlatformMeta();
  return <div className="mh-stats" role="status">
    {meta ? <><dl><div><dt>{tx('Public horse records','پرونده‌های عمومی اسب')}</dt><dd>{n(meta.horses)}</dd></div><div><dt>{tx('Recorded parents on both sides','اسب‌های دارای اطلاعات پدر و مادر')}</dt><dd>{n(meta.horsesWithBothParents)}</dd></div></dl><p>{tx('Snapshot as of','زمان تهیه آمار:')} <bdi>{meta.generatedAt}</bdi></p></> : <p>{tx('A current statistics snapshot is not available yet. You can still search the registry.','آمار به‌روز در دسترس نیست. جست‌وجوی اسب‌ها همچنان امکان‌پذیر است.')}</p>}
  </div>;
}

/** Task-first landing. No record/photo or statistics request is required for first paint. */
export function Welcome() {
  const { tx } = useI18n();
  const { style } = useAppearance();
  const [q,setQ] = useState('');
  const [stats,setStats] = useState(false);
  const modules = [
    {to:'/horses',tone:'registry',Icon:FileCheck2,title:tx('Horse registry','ثبت و استعلام اسب'),desc:tx('Find a record, view identifiers or submit a registration request.','اسب موردنظر را پیدا کنید، مشخصات آن را ببینید یا درخواست ثبت بدهید.')},
    {to:'/breeding',tone:'breeding',Icon:HeartHandshake,title:tx('Breeding & pedigree','پرورش و شجره‌نامه'),desc:tx('Compare parents and review shared ancestors.','نریان و مادیان را مقایسه کنید و اجداد مشترک را بررسی کنید.')},
    {to:'/sport',tone:'sport',Icon:Trophy,title:tx('Sport & racing','مسابقات و کورس'),desc:tx('Explore competition and racing records by source.','سوابق مسابقات و کورس را بر اساس منبع بررسی کنید.')},
    {to:'/people',tone:'people',Icon:UsersRound,title:tx('Equestrian community','جامعه سوارکاری'),desc:tx('Find owners, breeders, riders and organizations.','مالکان، پرورش‌دهندگان، سوارکاران و مراکز مرتبط را پیدا کنید.')},
    {to:'/services',tone:'services',Icon:Store,title:tx('Services & marketplace','خدمات و بازار اسب'),desc:tx('Explore service listings and available tools.','فهرست خدمات و ابزارهای موجود را ببینید.')},
    {to:'/news',tone:'news',Icon:GitBranch,title:tx('News & updates','اخبار و تازه‌ها'),desc:tx('Read updates about the equestrian community.','تازه‌های جامعه سوارکاری را دنبال کنید.')},
  ];
  return <Page phase="home"><div className={`mh-workspace ${style==='classic'?'mh-classic':''}`}>
    <section className="mh-hero" aria-labelledby="mh-home-title">
      <div className="mh-hero-content">
        <p className="mh-eyebrow"><span aria-hidden="true"/> {tx('Equestrian information platform','پایگاه اطلاعات اسب')}</p>
        <h1 id="mh-home-title">{tx('Welcome to the world of horses','به دنیای اسب‌ها خوش آمدید')}</h1>
        <p className="mh-intro">{tx('Find the information you need, from horse records and pedigrees to sport and services.','از شجره‌نامه و مشخصات اسب تا سوابق مسابقات و خدمات سوارکاری، اطلاعات موردنیازتان را پیدا کنید.')}</p>
        <form className="mh-search" onSubmit={e=>{e.preventDefault();go(q.trim()?`/horses?q=${encodeURIComponent(q.trim())}`:'/horses?browse=pages')}}>
          <label htmlFor="mh-home-search">{tx('Find a horse','جست‌وجوی اسب')}</label>
          <div className="mh-search-line"><Search size={20} aria-hidden="true"/><input id="mh-home-search" dir="auto" maxLength={300} value={q} onChange={e=>setQ(e.target.value)} placeholder={tx('Name or registration number','نام اسب یا شماره ثبت')}/><button type="submit" className="mh-primary">{tx('Search','جست‌وجو')}</button></div>
        </form>
        <div className="mh-actions"><a className="mh-secondary" href="#/horses?browse=pages">{tx('Browse all records','مرور فهرست اسب‌ها')}<ArrowRight size={17} aria-hidden="true"/></a><a className="mh-secondary" href="#/horses/register">{tx('Register a horse','درخواست ثبت اسب')}<ArrowRight size={17} aria-hidden="true"/></a></div>
      </div>
      <div className="mh-hero-art" aria-hidden="true"><svg viewBox="0 0 280 280" fill="none"><circle cx="140" cy="140" r="121" stroke="currentColor" opacity=".32"/><circle cx="140" cy="140" r="94" stroke="currentColor" opacity=".24"/><path d="M140 14 266 140 140 266 14 140Z M140 47 233 140 140 233 47 140Z" stroke="currentColor" opacity=".25"/><path d="M94 223c14-29 17-63 4-91l24-26 10-44 18 28 24-18-3 38c28 16 48 47 48 78l-25 15-38-23-16 43" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"/><path d="M170 126l6 4 M116 135c15 15 27 31 29 51" stroke="currentColor" strokeWidth="4" strokeLinecap="round"/></svg></div>
    </section>
    <section aria-labelledby="mh-sections"><div className="mh-section-heading"><h2 id="mh-sections">{tx('Where would you like to go?','از کجا شروع کنیم؟')}</h2><p>{tx('Choose a section to get started.','بخش موردنظر خود را انتخاب کنید.')}</p></div>
      <div className="mh-modules">{modules.map(({to,tone,Icon,title,desc})=><a href={'#'+to} key={to} className="mh-module" data-tone={tone}><span className="mh-icon"><Icon size={22} aria-hidden="true"/></span><span className="mh-module-text"><strong>{title}</strong><span>{desc}</span></span><ArrowRight className="mh-arrow" size={18} aria-hidden="true"/></a>)}</div>
    </section>
    <section className="mh-foot"><ShieldCheck aria-hidden="true" size={22}/><div><h2>{tx('Know what a record means','اعتبار اطلاعات')}</h2><p>{tx('Recorded information is not the same as official verification. Check each record’s source and evidence.','ثبت اطلاعات به معنی تأیید رسمی آن نیست. منبع و مدارک هر پرونده را بررسی کنید.')}</p><a href="#/services/process">{tx('About records and verification','راهنمای اعتبارسنجی اطلاعات')}</a></div></section>
    <section className="mh-foot"><ChartColumn size={22} aria-hidden="true"/><div><h2>{tx('Registry statistics','آمار ثبت اسب‌ها')}</h2><p>{tx('Load a published summary when you need it.','در صورت نیاز، آخرین آمار منتشرشده را ببینید.')}</p><button className="mh-secondary" aria-expanded={stats} onClick={()=>setStats(v=>!v)}>{stats?tx('Hide statistics','بستن آمار'):tx('Show statistics','نمایش آمار')}</button>{stats&&<RegistryNumbers/>}</div></section>
  </div></Page>;
}
