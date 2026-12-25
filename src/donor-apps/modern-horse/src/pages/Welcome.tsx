import { useState } from 'react';
import { ArrowRight, FileCheck2, GitBranch, HeartHandshake, Search, Trophy } from 'lucide-react';
import { horseById, px } from '../data';
import { useI18n } from '../i18n';
import { Ornament } from '../components/ui';
import { useAppearance } from '../appearance';
import { Page } from '../components/Shell';
import { go } from '../lib';
import { cn } from '../utils/cn';

/** A quiet eight-point star lattice — the geometry of Persian tilework, drawn as hairlines */
function GeoPattern() {
  return (
    <svg className="geo-fade pointer-events-none absolute inset-0 h-full w-full text-fg-navy-500 opacity-[.085]" aria-hidden>
      <defs>
        <pattern id="geo" width="64" height="64" patternUnits="userSpaceOnUse">
          <g fill="none" stroke="currentColor" strokeWidth="1">
            <rect x="14" y="14" width="36" height="36" />
            <rect x="14" y="14" width="36" height="36" transform="rotate(45 32 32)" />
            <circle cx="32" cy="32" r="6" />
          </g>
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#geo)" />
    </svg>
  );
}

function useDestinations() {
  const { tx } = useI18n();
  return [
    { to: '/horses', icon: <FileCheck2 />, phase: 'registry', verb: tx('Horse records', 'پروندهٔ اسب‌ها'), line: tx('Browse horses by breed, age or name.', 'اسب‌ها را بر اساس نژاد، سن یا نام مرور کنید.') },
    { to: '/breeding', icon: <HeartHandshake />, phase: 'breeding', verb: tx('Breeding', 'اصلاح نژاد'), line: tx('Compare pedigrees and find common ancestors.', 'شجره‌نامه‌ها را مقایسه کنید و نیاکان مشترک را بیابید.') },
    { to: '/sport', icon: <Trophy />, phase: 'sport', verb: tx('Competition results', 'نتایج مسابقات'), line: tx('Explore results and placings from past events.', 'نتایج و رتبه‌های اسب‌ها را در مسابقات گذشته ببینید.') },
    { to: '/horses/advanced', icon: <GitBranch />, phase: 'registry', verb: tx('Advanced search', 'جست‌وجوی پیشرفته'), line: tx('Narrow your search by sire, dam or breeder.', 'با نام پدر، مادر یا پرورش‌دهنده جست‌وجو کنید.') },
  ];
}

function WelcomeModern() {
  const { tx, lang, rtl } = useI18n();
  const [q, setQ] = useState('');
  const hero = horseById('nika')!;
  const search = (v: string) => go('/horses' + (v ? `?q=${encodeURIComponent(v)}` : ''));
  const nast = lang === 'fa' ? 'font-nastaliq' : '';
  // the photo sits on the end side and melts toward the text side
  const fade = `linear-gradient(to ${rtl ? 'right' : 'left'}, #000 52%, transparent 100%)`;
  const nastStyle = lang === 'fa' ? { fontSize: '0.84em', lineHeight: 1.45, marginTop: '-0.12em', paddingBottom: '0.22em' } : undefined;

  const doors = useDestinations();
  const quickBreeds = [
    { q: 'Arabian', label: tx('Arabian', 'عرب') },
    { q: 'Thoroughbred', label: tx('Thoroughbred', 'تروبرد') },
    { q: 'Turkoman', label: tx('Turkoman', 'ترکمن') },
    { q: 'Caspian', label: tx('Caspian', 'خزری') },
  ];

  return (
    <Page phase="home">
      <div className="mx-auto max-w-[1680px] space-y-3 pb-4 pt-0.5 sm:space-y-6 sm:pb-8 sm:pt-1">
        {/* ============ hero ============ */}
        <section data-tint="home" className="panel relative isolate overflow-hidden rounded-xl">
          <GeoPattern />

          {/* photograph: full height, flush with the card edge, dissolving into the page colour */}
          <div className="pointer-events-none absolute inset-y-0 end-0 hidden w-[46%] md:block lg:w-[44%]" aria-hidden>
            <img loading="lazy" decoding="async" src={px(hero.photo, 1000, 1000)} alt="" className="h-full w-full object-cover" style={{ objectPosition: 'center 28%', WebkitMaskImage: fade, maskImage: fade }} />
          </div>
          <a href="#/horses/advanced" className="absolute z-10 bottom-4 end-4 hidden rounded-lg bg-surface/95 px-4 py-2 shadow md:block">{tx('Advanced search','جست‌وجوی پیشرفته')}</a>

          <div className="relative px-4 py-4 sm:px-8 sm:py-7 md:pe-[46%] lg:pe-[44%]">
            <div className="min-w-0">
              <div className="flex items-center justify-between gap-2.5">
                <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
                  <img src="/f/modern-horse/logo.webp" alt="" className="h-11 w-11 shrink-0 rounded-full object-cover ring-1 ring-[#cfb07a]/65 shadow-sm sm:h-12 sm:w-12" />
                  <div className="flex min-w-0 items-center gap-2 text-[11px] font-bold uppercase tracking-[0.22em] text-fg-gold-700 sm:gap-3 sm:text-[11px] sm:tracking-[0.3em]">
                    <span className="h-px w-6 shrink-0 bg-od-gold-400 sm:w-8" /><span className="truncate">{tx('Equine registry', 'سامانهٔ اسب')}</span>
                  </div>
                </div>
                <a href="#/horses/advanced" className="flex min-h-11 shrink-0 items-center gap-2 rounded-full border border-line bg-surface-2/80 py-1 px-2.5 text-xs font-semibold text-fg-navy-800 md:hidden">
                  <GitBranch aria-hidden="true" className="size-4" />
                  <span className="max-w-[96px] truncate">{tx('Advanced','پیشرفته')}</span>
                </a>
              </div>
              <h1 className="mt-2 text-balance font-display text-[1.45rem] font-semibold leading-[1.14] text-fg-navy-900 sm:mt-3.5 sm:text-[2.2rem] lg:text-[2.6rem] xl:text-[2.9rem]">
                {tx('Discover', 'بانک اطلاعات')}
                <span className={cn('block text-fg-gold-700', nast)} style={nastStyle}>{tx('Iran’s horses', 'اسب‌های ایران')}</span>
              </h1>
              <p className="mt-1.5 max-w-xl text-[13px] leading-snug text-fg-navy-600 sm:mt-3 sm:text-[15px] sm:leading-relaxed">{tx('Find a horse by name or ID, explore its pedigree and check its competition history.', 'نام یا شناسهٔ اسب را وارد کنید تا شجره‌نامه و سوابق مسابقاتش را ببینید.')}</p>
              <form onSubmit={(e) => { e.preventDefault(); search(q.trim()); }} className="mt-3 flex w-full max-w-xl items-center gap-1.5 rounded-lg border border-line bg-field p-1 shadow-xs transition-colors focus-within:border-navy-500 focus-within:ring-2 focus-within:ring-navy-500/15 sm:mt-4">
                <Search className="hidden sm:block ms-2 h-4 w-4 shrink-0 text-fg-navy-400 sm:ms-2.5 sm:h-5 sm:w-5" />
                <input type="search" enterKeyHint="search" value={q} onChange={(e) => setQ(e.target.value)} aria-label={tx('Search horses', 'جست‌وجوی اسب')} placeholder={tx('Name or ID', 'نام یا شناسه')} className="min-h-11 min-w-0 flex-1 bg-transparent py-2 text-[16px] text-fg-navy-900 outline-none placeholder:text-fg-navy-400 sm:py-2.5 sm:text-[15px]" />
                <button className="min-h-11 btn-gold inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold text-white transition active:scale-95 sm:gap-2 sm:px-5 sm:py-2.5 sm:text-sm">{tx('Search', 'جست‌وجو')}<ArrowRight className="h-3.5 w-3.5 rtl:rotate-180 sm:h-4 sm:w-4" /></button>
              </form>
              <div className="mt-1 flex flex-wrap items-center justify-between gap-x-1 sm:justify-start sm:gap-x-2 text-xs">
                <span className="sr-only sm:not-sr-only text-fg-navy-500">{tx('Quick browse', 'مرور سریع')}:</span>
                {quickBreeds.map((b, i) => (
                  <span key={b.q} className="inline-flex items-center gap-1 sm:gap-2">
                    {i > 0 && <span aria-hidden="true" className="hidden sm:inline text-line">·</span>}
                    <a href={`#/horses/advanced?breed=${encodeURIComponent(b.q)}`} className="inline-flex min-h-9 items-center font-semibold text-fg-navy-800 underline-offset-4 transition-colors hover:text-fg-gold-700 hover:underline whitespace-nowrap">
                      {b.label}
                    </a>
                  </span>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* ============ four doors — one ledger, hairline-divided ============ */}
        <section aria-labelledby="start">
          <h2 id="start" className="sr-only">{tx('Explore the registry','بخش‌های سامانه')}</h2>
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
            {doors.map(d => (
              <a key={d.to} href={'#' + d.to} data-tint={d.phase}
                className="welcome-link panel group grid grid-cols-[auto_1fr_auto] items-center gap-3 rounded-xl p-3 sm:p-4">
                <span aria-hidden="true" className="welcome-icon grid h-10 w-10 place-items-center rounded-lg [&>svg]:size-5">{d.icon}</span>
                <span className="min-w-0">
                  <span className="block text-base font-bold leading-relaxed text-fg-navy-900">{d.verb}</span>
                  <span className="block text-[13px] leading-relaxed text-fg-navy-600">{d.line}</span>
                </span>
                <ArrowRight aria-hidden="true" className="size-4 text-fg-navy-600 rtl:rotate-180" />
              </a>
            ))}
          </div>
        </section>

        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5 text-xs text-fg-navy-500">
          <span className="flex items-center gap-2"><img src="/f/modern-horse/logo.webp" alt="" className="h-5 w-5 rounded-full object-cover ring-1 ring-[#cfb07a]/45" />{tx('Iran Horse Registry', 'بانک اطلاعات اسب‌های ایران')}</span>
          <span className="flex items-center gap-4 font-semibold"><a href="#/horses" className="hover:text-fg-navy-900">{tx('Registry', 'ثبت اسب‌ها')}</a><a href="#/breeding" className="hover:text-fg-navy-900">{tx('Breeding', 'پرورش')}</a><a href="#/dashboard" className="hover:text-fg-navy-900">{tx('Dashboard', 'داشبورد')}</a></span>
        </footer>
      </div>
    </Page>
  );
}

/* =====================================================================
   CLASSIC home — a masthead, a framed plate, four numbered columns.
   Nothing here is boxed: hairlines, serif type, and one photograph given room to breathe.
   ===================================================================== */
function WelcomeClassic() {
  const { tx, lang, n } = useI18n();
  const [q, setQ] = useState('');
  const fa = lang === 'fa';
  const hero = horseById('nika')!;
  const search = (v: string) => go('/horses' + (v ? `?q=${encodeURIComponent(v)}` : ''));
  const roman = ['I', 'II', 'III', 'IV'];

  const doors = useDestinations();

  return (
    <Page phase="home">
      <div className="mx-auto max-w-5xl pb-10 pt-2">
        {/* ---- masthead ---- */}
        <header className="px-2 pt-4 text-center sm:pt-6">
          <div className="text-[11px] font-semibold uppercase tracking-[0.36em] text-fg-gold-700">{tx('Equine registry', 'سامانهٔ اسب')}</div>
          <Ornament className="mx-auto mt-3" />
          <h1 className="mt-5 text-balance font-display text-[2.5rem] font-medium leading-[1.04] text-fg-navy-900 sm:text-[3.7rem]">
            {tx('Discover', 'بانک اطلاعات')}
            <span className={cn('block text-fg-gold-700', fa ? 'font-nastaliq' : 'italic')} style={fa ? { fontSize: '0.8em', lineHeight: 1.5, paddingBottom: '.15em' } : undefined}>{tx('Iran’s horses', 'اسب‌های ایران')}</span>
          </h1>
          <p className="mx-auto mt-4 max-w-xl text-pretty text-[16px] italic leading-relaxed text-fg-navy-600">{tx('Find a horse by name or ID, explore its pedigree and check its competition history.', 'نام یا شناسهٔ اسب را وارد کنید تا شجره‌نامه و سوابق مسابقاتش را ببینید.')}</p>
          <form onSubmit={(e) => { e.preventDefault(); search(q.trim()); }} className="mx-auto mt-7 flex max-w-md items-center gap-3 border-b border-fg-navy-400/60 pb-1.5 focus-within:border-od-gold-400">
            <Search className="mb-1 h-4 w-4 shrink-0 text-fg-navy-400" />
            <input type="search" enterKeyHint="search" value={q} onChange={(e) => setQ(e.target.value)} aria-label={tx('Search horses', 'جست‌وجوی اسب')} placeholder={tx('Name or ID', 'نام یا شناسه')} className="min-h-11 min-w-0 flex-1 bg-transparent text-[16px] text-fg-navy-900 outline-none placeholder:italic placeholder:text-fg-navy-400" />
            <button className="min-h-11 mb-0.5 inline-flex shrink-0 items-center gap-1.5 text-[12px] font-semibold uppercase tracking-[0.2em] text-fg-gold-700 transition hover:text-fg-gold-800">{tx('Search', 'جست‌وجو')}<ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" /></button>
          </form>
        </header>

        {/* ---- the plate ---- */}
        <figure className="mx-2 mt-9 sm:mx-6">
          <div className="plate">
            <div className="relative aspect-[4/3] overflow-hidden sm:aspect-[16/8]">
              <img src={px(hero.photo, 1600, 900)} alt="" className="h-full w-full object-cover" style={{ objectPosition: 'center 6%' }} />
            </div>
          </div>
          <figcaption className="mt-5 text-center"><a href="#/horses/advanced">{tx('Explore the registry','کاوش در سامانه ثبت')}</a></figcaption>
        </figure>


        {/* ---- four columns ---- */}
        <section className="mt-12" aria-labelledby="start">
          <div className="mb-5 flex items-center gap-4"><span className="h-px flex-1 bg-line" /><h2 id="start" className="font-display text-[1.45rem] font-semibold text-fg-navy-900">{tx('Where would you like to begin?', 'از کجا شروع می‌کنید؟')}</h2><span className="h-px flex-1 bg-line" /></div>
          <div className="grid gap-px overflow-hidden bg-line sm:grid-cols-2 lg:grid-cols-4">
            {doors.map((d, i) => (
              <a key={d.verb} href={'#' + d.to} className="group flex flex-col bg-canvas px-5 py-6 transition-colors duration-300 hover:bg-surface" style={{ animation: `enter .5s ${i * 70}ms both` }}>
                <span className="font-display text-[1.7rem] italic leading-none text-fg-gold-600">{fa ? n(i + 1) : roman[i]}</span>
                <span className="mt-3 font-display text-[1.6rem] font-semibold leading-none text-fg-navy-900">{d.verb}</span>
                <span className="mt-2.5 flex-1 text-[14px] leading-relaxed text-fg-navy-600">{d.line}</span>
                <span className="mt-4 inline-flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-[0.18em] text-fg-gold-700">{tx('Open', 'باز کردن')}<ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1 rtl:rotate-180 rtl:group-hover:-translate-x-1" /></span>
              </a>
            ))}
          </div>
        </section>

        <footer className="mt-14 text-center">
          <Ornament className="mx-auto" />
          <p className="mt-3 text-[12px] italic text-fg-navy-500">{tx('Iran Horse Registry', 'بانک اطلاعات اسب‌های ایران')}</p>
          <p className="mt-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-fg-navy-500"><a href="#/dashboard" className="hover:text-fg-navy-900">{tx('Dashboard', 'داشبورد')}</a><span className="mx-2.5 text-fg-gold-500">·</span><a href="#/roadmap" className="hover:text-fg-navy-900">{tx('Scope & roadmap', 'دامنه و نقشه راه')}</a><span className="mx-2.5 text-fg-gold-500">·</span><a href="#/news" className="hover:text-fg-navy-900">{tx('News', 'اخبار')}</a></p>
        </footer>
      </div>
    </Page>
  );
}

export function Welcome() {
  const { style } = useAppearance();
  return style === 'classic' ? <WelcomeClassic /> : <WelcomeModern />;
}
