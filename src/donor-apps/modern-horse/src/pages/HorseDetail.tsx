import { SourceNotes, useSourceNotes } from '../../../../frontend-kit/SourceNotes';
import { HorseRacingRecord } from '../../../../frontend-kit/RacingRecord';
import { raceMeetingDate } from '../../../../frontend-kit/racingPresentation';
import { competitionDisciplineLabel } from '../../../../frontend-kit/racingLabels';
import { isLatinOnlyText, localizeIranPlace } from '../../../../frontend-kit/iranPlaceLabels';
import { useHorseSection, type HorseSection } from '../../../../frontend-kit/useHorseSection';
import type { HorseCompetitionsResponse, HorseOwnershipResponse, HorseRacingResponse } from '../../../../contracts/platform';
import type { RegistryRole } from '../../../../frontend-kit/horsePeople';
import {PublicEvidence} from '../components/PublicEvidence';
import { OwnershipTimeline } from '../components/OwnershipTimeline';
import { formatRegistryDate } from '../../../../registry/dates';
import { Fragment, useMemo, useState, type ReactNode } from 'react';
import {
  AlertTriangle, ArrowRight, BadgeCheck, Baby, BookOpen, Building2, CalendarDays, ChevronRight, Cpu, Dna, FileText, Heart, House, Link2, MapPin, Medal, Palette, Ruler, ShieldCheck, Sparkles, Stethoscope, Tag, Trophy, Users, X,
} from 'lucide-react';
import { DISCIPLINE_L, horseById, horsePhotoSrc, type Horse, ageText, coatLabel, coatSwatch, sexDisplay, shownSex } from '../data';
import { aliasesOf, birthEstimated, conflictOf, documentsOf, idsOf, markingsOf, offspringOf, primaryTrust, provenanceOf, resultsOf, statusOf, TRUST_L } from '../records';
import { useI18n } from '../i18n';
import { useRole } from '../role';
import { useHealthAccess } from '../platform-data';
import { Card, Img, Notice, PanelHeader, Pill, Segmented, TrustBadge, VisPill } from '../components/ui';
import { Pedigree } from '../components/Pedigree';
import { ResultRow } from '../components/Sport';
import { Page } from '../components/Shell';
import { buildPedigree, completeness, flatten, repeatedKeys } from '../genetics';
import { horseTabs } from '../nav';
import { useBreeding } from '../store';
import { go, useMedia } from '../lib';
import { useLiveHorseState, useHydratedTick, useLineage, fetchDescendants, fetchHorseCompetitions, fetchHorseRacing, fetchHorseOwnership, fetchCoefficients, liveExtraOf, useLiveFetch, type LiveOffspringRecord, type LiveHorseStatus } from '../live';
import { CompetitionsTab, DocumentsTab, Empty, GeneticsTab, HealthTab, HistoryTab, OffspringTab, isLiveRecord } from './HorseTabs';
import { cn } from '../utils/cn';


type ProfileSections = {
  racing: HorseSection<HorseRacingResponse>;
  ownership: HorseSection<HorseOwnershipResponse>;
  competitions: HorseSection<HorseCompetitionsResponse>;
  offspring: HorseSection<LiveOffspringRecord>;
  notes: ReturnType<typeof useSourceNotes>;
};

export function HorseDetail({ id, tab }: { id: string; tab: string }) {
  const { tx, tr, n, lang, cal } = useI18n();
  const { setS, setM } = useBreeding();
  useHydratedTick(); // the live slice may carry this horse after boot
  const known = horseById(id);
  // real registry ids are numeric; demo mockup ids are slugs. A numeric id
  // missing from (or unregistered inside) the live map fetches its profile.
  const horseId = /^[1-9][0-9]*$/.test(id) && Number.isSafeInteger(Number(id)) ? Number(id) : null;
  const liveState = useLiveHorseState(horseId === null ? null : id);
  // Scope public section reads to the active tab so deep links (e.g. pedigree,
  // racing, offspring) do not fan out unrelated requests. Overview keeps its
  // summary cards intact; viewer-scoped flows stay strictly on demand.
  const needOverview = !tab || tab === 'overview';
  const sections: ProfileSections = {
    racing: useHorseSection(needOverview || tab === 'racing' ? horseId : null, fetchHorseRacing),
    ownership: useHorseSection(needOverview || tab === 'ownership' ? horseId : null, fetchHorseOwnership),
    competitions: useHorseSection(needOverview || tab === 'competitions' ? horseId : null, fetchHorseCompetitions),
    offspring: useHorseSection(needOverview || tab === 'offspring' ? horseId : null, fetchDescendants),
    notes: useSourceNotes(needOverview ? horseId : null),
  };
  const live = liveState.horse;
  const horse = /^[0-9]+$/.test(id) ? live : known;
  // LIVE WIRING: pull the platform's real ancestor tree (same pedigree endpoint
  // the core frontend uses) so parents and grandparents resolve from the DB.
  const lineTick = useLineage(horseId === null ? undefined : id, tab==='pedigree'?7:5);
  const stats = useStats(horse, lineTick);
  // R161 LIVE PARITY: the platform's own pedigree coefficients (COI +
  // completeness) for live records — same endpoint the core frontend uses.
  const coeffs = useLiveFetch(tab==='pedigree' && horse && /^[0-9]+$/.test(horse.id) ? horse.id : null, id=>fetchCoefficients(id,7));

  if (!horse) {
    if (liveState.loading) {
      return (
        <Page phase="registry">
          <div className="panel space-y-4 p-5 sm:p-6" aria-busy="true" aria-label={tx('Loading horse record…', 'در حال بارگذاری پرونده اسب…')}>
            <div className="flex items-center gap-3.5">
              <div className="h-14 w-14 shrink-0 animate-pulse rounded-lg bg-surface-2" />
              <div className="min-w-0 flex-1 space-y-2">
                <div className="h-5 w-48 max-w-full animate-pulse rounded-md bg-surface-2" />
                <div className="h-3.5 w-64 max-w-full animate-pulse rounded-md bg-surface-2" />
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {[0, 1, 2, 3].map((k) => (
                <div key={k} className="h-20 animate-pulse rounded-lg bg-surface-2/80" />
              ))}
            </div>
          </div>
        </Page>
      );
    }
    return (
      <Page phase="registry">
        <div className="panel grid min-h-[45vh] place-items-center p-8 text-center">
          <div>
            <div className="font-display text-2xl">{liveState.failed ? tx('Unable to load horse record', 'خطا در دریافت پرونده اسب') : tx('Horse not found', 'اسب یافت نشد')}</div>
            {liveState.failed&&<button className="p-3" onClick={()=>location.reload()}>{tx('Retry','تلاش مجدد')}</button>}
            <a href="#/horses" className="mt-3 inline-block font-semibold text-fg-sky-700 underline">{tx('Back to registry', 'بازگشت به ثبت اسب‌ها')}</a>
          </div>
        </div>
      </Page>
    );
  }

  const st = statusOf(horse);
  const al = aliasesOf(horse);
  const plan = () => { if (horse.gender === 'mare') setM(horse.id); else setS(horse.id); go('/breeding'); };
  const sep = (c = '') => <span className={c} aria-hidden>·</span>;

  return (
    <Page
      phase="registry"
      fill={tab === 'pedigree'}
      leading={<Img eager src={horsePhotoSrc(horse, 160, 160)} placeholder={horse.photo <= 0} alt="" pos={horse.pos} className="h-12 w-12 shrink-0 rounded-2xl ring-2 ring-surface sm:h-14 sm:w-14" />}
      title={<span className="flex flex-wrap items-center gap-x-2 gap-y-1">{tr(horse.name)}{!horse.registryFacts && <TrustBadge level={primaryTrust(horse)} />}{st.s !== 'alive' && <Pill tone={st.s === 'deceased' ? 'slate' : 'red'}>{st.s === 'deceased' ? tx('Deceased', 'تلف‌شده') : tx('Missing', 'مفقود')}</Pill>}{st.s === 'alive' && liveExtraOf(horse.id)?.deceased && <Pill tone="slate">{tx('Deceased', 'تلف‌شده')}</Pill>}{horse.sale && <Pill tone="gold" icon={<Tag className="h-3 w-3" />}>{tx('For sale', 'فروشی')}</Pill>}</span>}
      subtitle={<span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">{isLiveRecord(horse.id)&&<><a className="underline" href={`#/dashboard/claim/${horse.id}`}>{tx('Ownership claim','درخواست مالکیت')}</a><a className="underline" href={`#/dashboard/requests?horseId=${horse.id}`}>{tx('Suggest correction','پیشنهاد اصلاح')}</a><a className="underline" href={`#/dashboard/pairing/${horse.id}`}>{tx('Analyze pairing','تحلیل آمیزش')}</a></>}<span className="font-mono text-fg-navy-800" dir="ltr">{horse.regId}</span>{sep()}{tr(horse.breed)}{sep('max-sm:hidden')}<span className="max-sm:hidden">{tr(sexDisplay(horse))}</span>{sep('max-sm:hidden')}<span className="max-sm:hidden">{ageText(horse)==='—' ? tx('Age not recorded','سن ثبت نشده') : `${n(ageText(horse))} ${tx('years','ساله')}`} </span>{al.previous[0] && <>{sep('max-sm:hidden')}<span className="max-sm:hidden">{tx('formerly', 'نام قبلی:')} {tr(al.previous[0])}</span></>}</span>}
      actions={(horse.registryFacts ? horse.registryFacts.breedingSex && !liveExtraOf(horse.id)?.deceased : horse.gender !== 'gelding') && st.s === 'alive' ? <button onClick={plan} aria-label={tx('Plan a mating', 'برنامه‌ریزی کشش')} className="inline-flex items-center gap-2 rounded-xl bg-fuchsia-600 px-3.5 py-2 text-[13px] font-semibold text-white shadow-md shadow-fuchsia-600/20 transition hover:bg-fuchsia-700 max-sm:h-10 max-sm:w-10 max-sm:justify-center max-sm:px-0"><Heart className="h-4 w-4" /><span className="max-sm:hidden">{tx('Plan a mating', 'برنامه‌ریزی کشش')}</span></button> : undefined}
      tabs={horseTabs(horse.id, tx)}
    >
      {tab === 'pedigree' ? <Pedigree horse={horse} depth={4} controls fill meta={<>
        {horse.registryFacts ? <>
          <MiniStat label={tx('Complete · 7 gen','کامل · ۷ نسل')} value={coeffs.data?`${n(coeffs.data.completenessPercent)}%`:coeffs.done?'—':'…'} warn={!coeffs.data||coeffs.data.completenessPercent<60}/>
          <MiniStat label={tx('COI · 7 gen','هم‌خونی · ۷ نسل')} value={!coeffs.data||coeffs.data.status!=='ok'||coeffs.data.inbreedingPercent==null?'—':coeffs.data.zeroWithinIncomplete?tx('0% (incomplete)','۰٪ (ناقص)'):`${n(coeffs.data.inbreedingPercent)}%`} warn={!coeffs.data||coeffs.data.status!=='ok'||coeffs.data.completenessPercent<100}/>
          {coeffs.done&&(!coeffs.data||coeffs.data.status!=='ok')&&<small role="status">{tx('Estimate unavailable. Check pedigree integrity.','برآورد در دسترس نیست. صحت تبارنامه را بررسی کنید.')}</small>}
        </> : <>
          <MiniStat label={tx('Known · 5 gen','شناخته‌شده · ۵ نسل')} value={`${n(stats.known)}/${n(stats.total)}`}/>
          <MiniStat label={tx('Repeated ancestors','نیای تکراری')} value={n(stats.rep)} gold/>
        </>}
      </>} />
        : tab === 'offspring' ? (isLiveRecord(horse.id) ? <LiveOffspring read={sections.offspring} /> : <OffspringTab horse={horse} />)
          : tab === 'health' ? (isLiveRecord(horse.id) ? <section className="panel space-y-3 p-4"><p>{tx('Private health and reproduction records require authorization for this horse.','سوابق سلامت و تولیدمثل این اسب نیازمند مجوز دسترسی است.')}</p><a className="btn-gold inline-flex min-h-11 items-center rounded-xl px-4" href={`#/dashboard/care/${horse.id}`}>{tx('Check care access','بررسی دسترسی مراقبت')}</a></section> : <HealthTab horse={horse} />)
            : tab === 'genetics' ? (isLiveRecord(horse.id) ? <><a className="inline-flex min-h-11 items-center px-3 underline" href={`#/dashboard/genetics/${horse.id}`}>{tx('Open authorized genetics workspace','ورود به فضای مجاز ژنتیک')}</a><PublicEvidence key={horse.id} id={horse.id} kind="genetics" /></> : <GeneticsTab horse={horse} />)
              : tab === 'racing' && isLiveRecord(horse.id) ? <div className="panel min-w-0"><HorseRacingRecord read={sections.racing} locale={lang} calendar={cal} raceHref={raceId => `#/sport/sources/${encodeURIComponent(raceId)}`} /></div>
                : tab === 'competitions' ? (isLiveRecord(horse.id) ? <LiveCompetitionsTab horse={horse} read={sections.competitions} /> : <CompetitionsTab horse={horse} />)
                : tab === 'ownership' && isLiveRecord(horse.id) ? <OwnershipTimeline read={sections.ownership} />
                : tab === 'documents' ? (isLiveRecord(horse.id) ? <section className="panel flex flex-wrap gap-3 p-4"><a className="btn-gold inline-flex min-h-11 items-center rounded-xl px-4" href={`#/dashboard/documents/${horse.id}`}>{tx('Photos and private documents','عکس‌ها و مدارک خصوصی')}</a><a className="inline-flex min-h-11 items-center rounded-xl border border-line px-4" href={`#/dashboard/evidence/${horse.id}`}>{tx('Issuer credentials and scope','گواهی‌ها و دامنه اعتبار')}</a></section> : <DocumentsTab horse={horse} />)
                  : tab === 'history' ? (isLiveRecord(horse.id) ? <PublicEvidence key={horse.id} id={horse.id} kind="attestations" /> : <HistoryTab horse={horse} />)
                    : <Overview horse={horse} sections={sections} roles={liveState.roles} />}
    </Page>
  );
}

function useStats(horse: Horse | undefined, lineTick = 0) {
  return useMemo(() => {
    if (!horse) return { known: 0, total: 0, rep: 0, c7: 0 };
    const root = buildPedigree(horse, 5);
    const all = flatten(root).filter((x) => !x.isRoot);
    return { known: all.filter((x) => x.name).length, total: Math.pow(2, 6) - 2, rep: repeatedKeys(root).size, c7: completeness(horse, 7).pct };
  }, [horse, lineTick]);
}

/* ---------- R161 LIVE PARITY — real registry panes for live records ----------
 * Offspring from GET /api/horses/:id/descendants, competition history from
 * GET /api/horses/:id/competitions, the federation racing record from
 * GET /api/horses/:id/racing and the platform's own pedigree coefficients —
 * the same endpoints the core frontend serves. Honest empty states when the
 * platform holds nothing; nothing is invented. */

function LiveOffspring({ read }: { read: ProfileSections['offspring'] }) {
  const { tx, tr, n, date } = useI18n();
  const { data } = read;
  if (!data) return <div className="panel p-3"><SectionNotice phase={read.phase} retry={read.retry} /></div>;
  const kids = data.kids;
  if (!kids.length) return <Empty icon={<Baby />} title={tx('No offspring on record yet', 'هنوز کره‌ای ثبت نشده است')} sub={tx('Offspring recorded in the national registry will appear here.', 'کره‌های ثبت‌شده در سامانه ملی اینجا نمایش داده می‌شوند.')} />;
  return (
    <div className="panel divide-y divide-line">
      <div className="flex items-center justify-between px-3 py-2.5">
        <h3 className="flex items-center gap-1.5 text-[13px] font-bold text-fg-navy-900"><Baby className="h-4 w-4 text-fg-fuchsia-600" />{tx('Registered offspring', 'کره‌های ثبت‌شده')}</h3>
        <span className="text-xs font-semibold text-fg-navy-500">{n(kids.length)}{data?.truncated ? '+' : ''}</span>
      </div>
      {kids.map((k) => (
        <a key={k.id} href={`#/horses/${k.id}`} className="flex items-center gap-2.5 px-3 py-2 transition hover:bg-surface-2">
          <Img src={horsePhotoSrc(k, 60, 60)} placeholder={k.photo <= 0} alt="" pos={k.pos} className="h-8 w-8 shrink-0 rounded-lg" />
          <span className="min-w-0 flex-1 leading-tight"><b className="block truncate text-[13px] font-semibold text-fg-navy-900">{tr(k.name)}</b><span className="text-[11px] text-fg-navy-500">{k.regId ? <span className="font-mono" dir="ltr">{k.regId}</span> : null}{k.regId ? ' · ' : ''}{tr(k.breed)} · {date(k.birth, 'year')}</span></span>
          <ChevronRight className="h-4 w-4 shrink-0 text-fg-navy-300 rtl:rotate-180" />
        </a>
      ))}
    </div>
  );
}

function SectionNotice({ phase, retry }: Pick<HorseSection<unknown>, 'phase' | 'retry'>) {
  const { tx } = useI18n();
  return phase === 'error' ? <div role="alert" className="text-[13px]">
    {tx('Could not load this section.', 'این بخش بارگذاری نشد.')} <button type="button" className="min-h-11 underline" onClick={retry}>{tx('Try again', 'تلاش دوباره')}</button>
  </div> : <div role="status" aria-label={tx('Loading…', 'در حال بارگذاری…')} className="space-y-2 py-1"><div className="h-3 w-3/4 animate-pulse rounded bg-surface-2" /><div className="h-3 w-1/2 animate-pulse rounded bg-surface-2" /></div>;
}

/** The two sport feeds can succeed, fail or be empty independently. */
function LiveCompetitionMini({ horseId, competitions, racing }: { horseId: string } & Pick<ProfileSections, 'competitions' | 'racing'>) {
  const { tx, n, lang, cal } = useI18n();
  const lastRace = raceMeetingDate(racing.data?.summary.last_race_date ?? null, lang, cal);
  return <div className="space-y-2 text-[13px]" data-surface="horse-sport-overview">
    <div className="rounded-lg bg-surface-2 p-2">
      <a href={`#/horses/${horseId}/racing`} className="font-bold underline">{tx('Racing record', 'کارنامهٔ کورس')}</a>
      {racing.data ? (racing.data.results.length ? <div>{n(racing.data.summary.starts)} {tx('recorded starts', 'استارت ثبت‌شده')}{lastRace && <> · <time dir="ltr" dateTime={lastRace.iso}>{lastRace.text}</time></>}</div>
        : <p>{tx('No linked racing entries in the archive.', 'ورودی کورس در آرشیو پیوند نخورده است.')}</p>) : <SectionNotice phase={racing.phase} retry={racing.retry} />}
    </div>
    <div>
      <a href={`#/horses/${horseId}/competitions`} className="font-semibold underline">{tx('Equestrian events', 'مسابقات سوارکاری')}</a>
      {competitions.data ? (competitions.data.results.length ? <div>{n(competitions.data.summary.starts)} {tx('recorded starts', 'استارت ثبت‌شده')}</div>
        : <p>{tx('No linked event results.', 'نتیجه‌ای از مسابقات سوارکاری پیوند نخورده است.')}</p>) : <SectionNotice phase={competitions.phase} retry={competitions.retry} />}
    </div>
  </div>;
}

function LiveKidCount({ read }: { read: ProfileSections['offspring'] }) {
  const { tx, n } = useI18n();
  if (!read.data) return read.phase === 'error' ? <span className="text-fg-navy-500">{tx('Unavailable', 'در دسترس نیست')}</span> : <span role="status" aria-label={tx('Loading…', 'در حال بارگذاری…')} className="inline-block h-3.5 w-16 animate-pulse rounded bg-surface-2 align-middle" />;
  const count = read.data.kids.length;
  if (!count) return <span className="text-fg-navy-500">{tx('None registered yet', 'هنوز ثبت نشده')}</span>;
  return <span><b>{n(count)}{read.data.truncated ? '+' : ''}</b> {tx('registered', 'ثبت‌شده')}</span>;
}

function LiveCompetitionsTab({ horse, read }: { horse: Horse; read: ProfileSections['competitions'] }) {
  const { tx, n, date, lang } = useI18n();
  const c = read.data;
  return <section className="panel space-y-2 p-3" data-surface="horse-competitions">
    <h2 className="flex items-center gap-1.5 font-bold"><Trophy className="h-4 w-4 text-fg-gold-600" />{tx('Equestrian events', 'مسابقات سوارکاری')}</h2>
    <a className="inline-flex min-h-11 items-center underline" href={`#/horses/${horse.id}/racing`}>{tx('See the separate racing record', 'مشاهدهٔ کارنامهٔ کورس')} →</a>
    {!c ? <SectionNotice phase={read.phase} retry={read.retry} /> : c.results.length ? <>
      <div className="grid grid-cols-2 gap-2 text-center sm:grid-cols-4">{[
        [c.summary.starts, tx('Starts', 'استارت')], [c.summary.wins, tx('Wins', 'مقام اول')],
        [c.summary.podium, tx('Podiums', 'سکو')], [c.summary.eliminations, tx('Eliminated', 'حذف')],
      ].map(([value, label]) => <div key={label} className="stat-tile rounded-lg bg-gold-100/70 p-2"><b>{n(value)}</b><div className="text-xs">{label}</div></div>)}</div>
      <div className="divide-y divide-line">{c.results.map(res => <div key={res.id} className="flex flex-wrap items-start gap-2 py-2 text-[13px]">
        <span className="rounded-md bg-surface-2 px-2 py-1">{Number(res.is_withdrawn) === 1 ? tx('Withdrawn', 'انصراف') : Number(res.is_eliminated) === 1 ? tx('Eliminated', 'حذف') : res.placement != null && res.placement > 0 ? n(res.placement) : '—'}</span>
        <div className="min-w-0 flex-1"><b dir="auto">{res.competition_name || '—'}</b><div className="break-words text-xs">{[
          res.event_date ? date(res.event_date, 'long') : '', competitionDisciplineLabel(res.discipline, lang), res.class_name, res.rider_name,
        ].filter(Boolean).join(' · ')}</div></div>
        {res.score != null && <bdi className="text-xs">{res.score}</bdi>}
      </div>)}</div>
      {c.history_page?.has_more && <a href={`/horse/${horse.id}`} className="text-sm underline">{tx('Recent results shown. Open the full dossier.', 'نتایج اخیر نمایش داده شده‌اند. پروندهٔ کامل را باز کنید.')}</a>}
    </> : <p>{tx('No equestrian event results linked yet.', 'هنوز نتیجه‌ای از مسابقات سوارکاری پیوند نخورده است.')}</p>}
  </section>;
}

function RegistryRoleNames({ value }: { value?: RegistryRole }) {
  const { tx, tr, lang } = useI18n();
  return <span className="flex flex-col items-start gap-1 min-w-0 break-words text-start">
    {value?.names.length ? value.names.map((label, i) => {
      const txt = tr(label);
      const latinOnly = lang === 'fa' && isLatinOnlyText(txt);
      return <span key={i} className="inline-flex max-w-full flex-wrap items-center gap-1.5 text-start">
        <bdi dir={latinOnly ? 'ltr' : 'auto'} className={cn('max-w-full break-words', latinOnly && 'mh-latin-name')}>{txt}</bdi>
        {latinOnly && <span className="mh-latin-tag" title={tx('Persian spelling is not recorded in the registry', 'نام فارسی در پروندهٔ ثبت موجود نیست')}>EN</span>}
      </span>;
    }) : <span className="text-fg-navy-400">—</span>}
    {value?.ambiguous && <small className="block font-normal text-fg-amber-700">{tx('Multiple or incomplete registry records.', 'اطلاعات پرونده چندگانه یا ناقص است.')}</small>}
  </span>;
}

const MiniStat = ({ label, value, gold, warn }: { label: string; value: string; gold?: boolean; warn?: boolean }) => (
  <div className="flex items-baseline gap-2">
    <span className="text-[11px] font-bold uppercase tracking-wider text-fg-navy-500">{label}</span>
    <span className={cn('font-display text-lg font-semibold leading-none', gold ? 'text-fg-gold-700' : warn ? 'text-amber-600' : 'text-fg-navy-900')}>{value}</span>
  </div>
);

type Sec = 'details' | 'pedigree' | 'activity' | 'trust';

/* ---------- Overview: a fixed-height app screen on laptops, a section switcher on phones ---------- */
function Overview({ horse, sections, roles }: { horse: Horse; sections: ProfileSections; roles?: LiveHorseStatus['roles'] }) {
  const { tx, tr, n, date } = useI18n();
  const { can } = useRole();
  const access = useHealthAccess(horse.id);
  const wide = useMedia('(min-width:768px)');
  const short = useMedia('(max-height:739px)');
  const [sec, setSec] = useState<Sec>('details');
  const [dismissed, setDismissed] = useState(false);
  /* LIVE WIRING: a real registry record shows only what the platform truly
   * holds. Hash-derived sample facts (markings, identifiers, sport results,
   * provenance) stay demo-only so nothing is invented about a live animal. */
  const live = /^[0-9]+$/.test(horse.id);
  const results = live ? [] : resultsOf(horse);
  const ids = live ? null : idsOf(horse);
  const st = statusOf(horse);
  const conflict = conflictOf(horse);
  const provAll = useMemo(() => provenanceOf(horse), [horse]);
  const kidsAll = useMemo(() => offspringOf(horse), [horse]);
  const docsAll = useMemo(() => documentsOf(horse), [horse]);
  const prov = live ? [] : provAll;
  const kids = live ? [] : kidsAll;
  const docs = live ? [] : docsAll;
  const y0 = +horse.birth.slice(0, 4);
  const vis = (k: Sec) => (sec === k ? '' : 'max-md:hidden');

  const SEXC = { stallion: 'bg-blue-100 text-fg-blue-800', mare: 'bg-rose-100 text-fg-rose-800', gelding: 'bg-slate-200 text-fg-slate-700' } as const;
  const DISC = { jumping: 'bg-gold-100 text-fg-gold-800', dressage: 'bg-fuchsia-100 text-fg-fuchsia-800', endurance: 'bg-teal-100 text-fg-teal-800' } as const;
  const SEXBAR = { stallion: 'bg-blue-500', mare: 'bg-rose-500', gelding: 'bg-slate-500' } as const;
  const {lang,cal}=useI18n();
  const born = horse.registryFacts ? horse.registryFacts.birth ? formatRegistryDate(horse.registryFacts.birth,cal==='jalali'?'solar_hijri':'gregorian',lang).text : '—' : birthEstimated(horse) ? tx(`c. ${y0} (est. ${y0 - 1}–${y0 + 1})`, `حدود ${n(String(y0))} (تخمین ${n(String(y0 - 1))}–${n(String(y0 + 1))})`) : date(horse.birth, 'long');
  const pill = (cls: string, t: string) => <span className={cn('inline-flex rounded-md px-2 py-0.5 text-[11px] font-semibold tabular-nums', cls)}>{t}</span>;
  type Row = [ReactNode, string, ReactNode];
  const groups: { title: string; tint: 'registry' | 'sport' | 'people'; dot: string; head: string; tile: string; rows: Row[] }[] = [
    { title: tx('Identity', 'هویت'), tint: 'registry', dot: 'bg-sky-500', head: 'text-fg-sky-700', tile: 'bg-sky-100 text-fg-sky-700', rows: [
      [<BadgeCheck key="a" />, tx('Breed', 'نژاد'), tr(horse.breed)],
      [<Users key="b" />, tx('Sex', 'جنس'), pill((shownSex(horse)?SEXC[horse.gender]:'bg-slate-100'), tr(sexDisplay(horse)))],
      [<CalendarDays key="c" />, tx('Born', 'تولد'), born],
    ] },
    { title: tx('Appearance', 'ظاهر'), tint: 'sport', dot: 'bg-amber-500', head: 'text-fg-amber-700', tile: 'bg-amber-100 text-fg-amber-700', rows: [
      [<Palette key="d" />, tx('Colour', 'رنگ'), <span key="d2" className="flex items-start gap-1.5"><span className="mt-[3px] h-3 w-3 shrink-0 rounded-full ring-1 ring-black/10" style={{ background: coatSwatch(horse) }} />{tr(coatLabel(horse))}</span>],
      ...(live ? [] : [[<Sparkles key="e" />, tx('Markings', 'علائم'), tr(markingsOf(horse))]] as Row[]),
      ...(live ? [] : [[<Ruler key="f" />, tx('Height', 'قد'), `${n(horse.height)} ${tx('cm', 'سانتی‌متر')}`]] as Row[]),
    ] },
    { title: tx('Role & place', 'نقش و محل'), tint: 'people', dot: 'bg-indigo-500', head: 'text-fg-indigo-700', tile: 'bg-indigo-100 text-fg-indigo-700', rows: [
      ...(live ? [] : [[<Trophy key="g" />, tx('Discipline', 'رشته'), pill(DISC[horse.discipline], tr(DISCIPLINE_L[horse.discipline]))]] as Row[]),
      [<MapPin key="h" />, live ? tx('Birthplace','محل تولد') : tx('Kept at','محل نگهداری'), (() => {
        const loc = localizeIranPlace(tr(horse.location), lang) || '—';
        const latinOnly = lang === 'fa' && isLatinOnlyText(loc);
        return <span className="inline-flex max-w-full flex-wrap items-center gap-1.5 text-start">
          <bdi dir={latinOnly ? 'ltr' : 'auto'} className={cn(latinOnly && 'mh-latin-name')}>{loc}</bdi>
          {latinOnly && <span className="mh-latin-tag" title={tx('Persian name is not recorded in the registry', 'نام فارسی در پروندهٔ ثبت موجود نیست')}>EN</span>}
        </span>;
      })()],
      [<Building2 key="i" />, (live ? tx('Owner on registry record', 'مالک در پروندهٔ ثبت') : tx('Owner', 'مالک')), live ? <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-0.5"><RegistryRoleNames value={roles?.owner} /><a href={`#/horses/${horse.id}/ownership`} className="text-[11px] font-semibold text-fg-sky-700 underline underline-offset-2">{sections.ownership.data?.periods?.length ? tx(`Timeline (${n(sections.ownership.data.periods.length)})`, `تاریخچه (${n(sections.ownership.data.periods.length)})`) : tx('Timeline', 'تاریخچه')}</a></span> : tr(horse.owner)],
      [<House key="j" />, tx('Breeder', 'پرورش‌دهنده'), live ? <RegistryRoleNames value={roles?.breeder} /> : tr(horse.breeder)],
    ] },
  ];
  const idRows: [string, string][] = live
    ? [[tx('Registration No.', 'شماره ثبت'), horse.regId || '—']]
    : [[tx('Microchip', 'میکروچیپ'), ids!.chip], [tx('Passport', 'پاسپورت'), ids!.passport], [tx('Studbook', 'تبارنامه'), ids!.studbook], ['UELN', ids!.ueln], ...(ids!.fei ? ([['FEI', ids!.fei]] as [string, string][]) : [])];
  const stat = [[results.length, tx('Starts', 'استارت')], [results.filter((r) => r.place <= 3).length, tx('Podiums', 'سکو')], [results.filter((r) => r.place === 1).length, tx('Wins', 'مقام اول')]];
  const docsHave = docs.filter((d) => d.level !== 'missing').length;

  const glance: { to: string; tile: string; icon: ReactNode; label: string; body: ReactNode }[] = [
    { to: 'health', tile: 'bg-sky-100 text-fg-sky-700', icon: <Stethoscope />, label: tx('Health', 'سلامت'), body: live
      ? <span className="text-fg-navy-500">{tx('Not displayed here','اینجا نمایش داده نمی‌شود')}</span>
      : access.allowed
        ? <span className="text-fg-navy-700">{horse.carrier ? <b className="text-fg-red-800">{tx(`Carrier: ${horse.carrier.join(', ')}`, `ناقل: ${horse.carrier.join('، ')}`)}</b> : tx('Vaccinations up to date', 'واکسن به‌روز')} · {date(horse.lastVet)}</span>
        : <span className="text-fg-navy-700">{horse.verified.passport ? tx('Documents reviewed', 'مدارک بررسی شد') : tx('Not reviewed', 'بررسی نشده')} <VisPill vis="private" /></span> },
    { to: 'offspring', tile: 'bg-fuchsia-100 text-fg-fuchsia-700', icon: <Baby />, label: tx('Offspring', 'کره‌ها'), body: horse.gender === 'gelding' && !live ? <span className="text-fg-navy-500">{tx('Not applicable', 'قابل اعمال نیست')}</span> : live ? <LiveKidCount read={sections.offspring} /> : kids.length ? (
      <span className="flex items-center gap-1.5"><span className="flex -space-x-2 rtl:space-x-reverse">{kids.slice(0, 3).map((k) => <Img key={k.id} src={horsePhotoSrc(k, 40, 40)} placeholder={k.photo <= 0} alt="" pos={k.pos} className="h-5 w-5 rounded-full ring-2 ring-surface" />)}</span><b className="text-fg-navy-800">{n(kids.length)}</b> <span className="text-fg-navy-600">{tx('registered', 'ثبت‌شده')}</span></span>
    ) : <span className="text-fg-navy-500">{tx('None registered yet', 'هنوز ثبت نشده')}</span> },
    { to: 'genetics', tile: 'bg-fuchsia-100 text-fg-fuchsia-700', icon: <Dna />, label: tx('Genetics', 'ژنتیک'), body: horse.dna ? <span className="flex items-center gap-1.5"><TrustBadge level="dna" /></span> : <span className="text-fg-navy-500">{tx('View public tests','مشاهده آزمایش‌های عمومی')}</span> },
    { to: 'documents', tile: 'bg-sky-100 text-fg-sky-700', icon: <FileText />, label: tx('Documents', 'مدارک'), body: live ? <span className="text-fg-navy-500">{tx('Not displayed here','اینجا نمایش داده نمی‌شود')}</span> : <span className="text-fg-navy-700"><b>{n(docsHave)}</b> / {n(docs.length)} {tx('on file', 'موجود')}</span> },
  ];

  const card = 'min-w-0';
  return (
    <div className="flex w-full flex-col gap-3 sm:gap-4">
      {/* phone only: one section at a time */}
      <div className="md:hidden">
        <Segmented<Sec> label="Section" value={sec} onChange={setSec} phase="registry" items={[
          { v: 'details', l: tx('Details', 'جزئیات') }, { v: 'pedigree', l: tx('Pedigree', 'شجره') }, { v: 'activity', l: tx('Activity', 'فعالیت') }, { v: 'trust', l: tx('Trust', 'اعتبار') },
        ]} />
      </div>

      <div className="grid w-full min-w-0 grid-cols-1 gap-3 sm:gap-4 md:grid-cols-12 md:items-start">
        {/* A — who: photo + colour-coded facts */}
        <div className={cn(card, vis('details'), 'flex flex-col gap-3 md:col-span-5 xl:col-span-3')}>
          <div className="panel overflow-hidden" data-tint="registry">
            <div className="relative">
              <Img
                eager
                src={horsePhotoSrc(horse, 640, 400)}
                placeholder={horse.photo <= 0}
                placeholderLabel={tx('Breed illustration', 'تصویر نمونه نژاد')}
                alt={tr(horse.name)}
                pos={horse.pos}
                className={cn('h-[192px] w-full sm:h-[208px] md:h-auto md:aspect-[16/10]', st.s === 'deceased' && 'grayscale')}
              />
              {horse.sale && <span className="absolute start-2 top-2 inline-flex items-center gap-1 rounded-full bg-gold-500 px-2 py-0.5 text-[11px] font-bold text-white shadow"><Tag className="h-3 w-3" />{n(horse.sale.priceM)} {tx('M', 'م')}</span>}
            </div>
            <div className={cn('h-1', (shownSex(horse)?SEXBAR[horse.gender]:'bg-slate-300'))} />
            {wide ? (
              <div className="flex flex-col gap-2.5 p-2.5 sm:p-3">
                {groups.map((g) => (
                  <section key={g.title} data-tint={g.tint} className="mh-group-tint mh-fact-card rounded-xl p-3">
                    <h3 data-gh="" className={cn('mb-2 flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-[0.08em] rtl:tracking-normal', g.head)}>
                      <span data-dot="" className={cn('h-2.5 w-2.5 rounded-full ring-2 ring-white/80 dark:ring-black/30', g.dot)} />
                      {g.title}
                    </h3>
                    <dl className="mh-fact-list">
                      {g.rows.map(([ic, k, v]) => (
                        <div key={k} className="mh-fact-row">
                          <dt className="flex min-w-0 items-center gap-2 text-xs font-semibold text-fg-navy-600">
                            <span data-ico="" className={cn('grid h-6 w-6 shrink-0 place-items-center rounded-lg shadow-xs [&>svg]:h-3.5 [&>svg]:w-3.5', g.tile)}>{ic}</span>
                            <span className="leading-tight">{k}</span>
                          </dt>
                          <dd className="min-w-0 text-start text-[13px] font-bold leading-snug text-fg-navy-900">{v}</dd>
                        </div>
                      ))}
                    </dl>
                  </section>
                ))}
              </div>
            ) : (
              <dl className="grid grid-cols-2 gap-x-3 gap-y-3 p-3">
                {groups.flatMap((g) => g.rows.map(([ic, k, v]) => (
                  <div key={k} className="flex min-w-0 items-start gap-2">
                    <span data-ico="" className={cn('mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-md [&>svg]:h-3.5 [&>svg]:w-3.5', g.tile)}>{ic}</span>
                    <div className="min-w-0"><dt className="text-[11px] font-bold uppercase tracking-wider text-fg-navy-500">{k}</dt><dd className="text-[13px] font-semibold leading-snug text-fg-navy-900">{v}</dd></div>
                  </div>
                )))}
              </dl>
            )}
          </div>
          {live && <div className="xl:hidden"><SourceNotes read={sections.notes} fa={lang==='fa'}/></div>}
        </div>

        {/* Center column (B + C stacked directly without vertical voids) */}
        <div className={cn(card, (sec === 'pedigree' || sec === 'activity') ? '' : 'max-md:hidden', 'flex flex-col gap-3 sm:gap-4 md:col-span-7 xl:col-span-6')}>
          {/* B — lineage */}
          <div className={cn(card, vis('pedigree'), 'space-y-3')}>
            {st.s !== 'alive' && <Notice tone={st.s === 'deceased' ? 'slate' : 'red'} icon={<AlertTriangle />} title={st.s === 'deceased' ? tx(`Deceased on ${date(st.date!)}`, `تلف‌شده در ${date(st.date!)}`) : tx(`Reported missing on ${date(st.date!)}`, `مفقود شده در ${date(st.date!)}`)}>{tx('Future events are blocked until the status is officially corrected.', 'رویدادهای آینده تا اصلاح رسمی وضعیت مسدود است.')}</Notice>}
            {conflict && !dismissed && (
              <div className="flex items-center gap-2.5 rounded-xl border border-red-300 bg-red-100/60 px-3 py-2 text-fg-red-900">
                <AlertTriangle className="h-4 w-4 shrink-0 text-red-600" />
                <div className="min-w-0 flex-1 text-xs leading-snug">{tr(conflict.msg)}</div>
                {can('verify') && <a href="#/admin/queue" className="shrink-0 rounded-lg bg-field px-2.5 py-1 text-xs font-semibold shadow-sm">{tx('Open case', 'باز کردن پرونده')}</a>}
                <button onClick={() => setDismissed(true)} className="shrink-0 text-red-500 hover:text-red-700" aria-label="Dismiss"><X className="h-4 w-4" /></button>
              </div>
            )}
            <Card tint="breeding" className="p-3">
              <PanelHeader phase="breeding" icon={<Link2 />} title={tx('Pedigree', 'شجره‌نامه')} sub={<span className="max-sm:hidden">{tx('Select an ancestor to open their profile', 'برای مشاهده پروفایل، هر نام را انتخاب کنید')}</span>}
                action={<a href={`#/horses/${horse.id}/pedigree`} className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-sky-700">{tx('Full view', 'نمای کامل')}<ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" /></a>} />
              <Pedigree horse={horse} depth={3} compact dense={short} />
            </Card>
          </div>

          {/* C — activity: results + at a glance sits directly under pedigree */}
          <div className={cn(card, vis('activity'), 'grid content-start gap-3 sm:grid-cols-2 sm:gap-4')}>
            <Card tint="sport" className="p-3">
              <PanelHeader phase="sport" icon={<Trophy />} title={tx('Sport record', 'سوابق ورزشی')} action={<a href={`#/horses/${horse.id}/competitions`} className="text-xs font-semibold text-fg-gold-700 hover:underline">{tx('All', 'همه')} →</a>} />
              {live ? <LiveCompetitionMini horseId={horse.id} competitions={sections.competitions} racing={sections.racing} /> : <>
                <div className="mb-2 grid grid-cols-3 gap-2 text-center">{stat.map(([v, l]) => <div key={String(l)} className="stat-tile rounded-lg bg-gold-100/70 py-1"><div className="stat-num font-display text-base font-semibold leading-none text-fg-gold-700">{n(v as number)}</div><div className="mt-0.5 text-[11px] font-semibold text-fg-navy-500">{l}</div></div>)}</div>
                {results.length ? <div className="-mx-1">{results.slice(0, 2).map((r) => <ResultRow key={r.id} r={r} compact />)}</div> : <p className="flex items-center gap-2 text-[13px] text-fg-navy-500"><Medal className="h-4 w-4" />{tx('No recorded results yet.', 'هنوز نتیجه‌ای ثبت نشده است.')}</p>}
              </>}
            </Card>
            <Card tint="home" className="p-3">
              <PanelHeader phase="home" icon={<Sparkles />} title={tx('At a glance', 'در یک نگاه')} />
              <ul className="-mx-1">
                {glance.map((g) => (
                  <li key={g.to}>
                    <a href={`#/horses/${horse.id}/${g.to}`} className="group flex items-center gap-2.5 rounded-xl px-1.5 py-1.5 transition hover:bg-surface-2">
                      <span className={cn('grid h-7 w-7 shrink-0 place-items-center rounded-lg [&>svg]:h-3.5 [&>svg]:w-3.5', g.tile)}>{g.icon}</span>
                      <span className="min-w-0 flex-1 leading-tight"><b className="block text-xs text-fg-navy-500">{g.label}</b><span className="text-[13px] font-semibold">{g.body}</span></span>
                      <ChevronRight className="h-4 w-4 shrink-0 text-fg-navy-300 transition group-hover:text-fg-navy-600 rtl:rotate-180" />
                    </a>
                  </li>
                ))}
              </ul>
            </Card>
          </div>
        </div>

        {/* D — how far it can be trusted + identifiers + source notes */}
        <div className={cn(card, vis('trust'), 'grid content-start gap-3 self-start sm:grid-cols-2 md:col-span-12 xl:col-span-3 xl:grid-cols-1')}>
          <Card tint="services" className="p-3">
            <PanelHeader phase="services" icon={<ShieldCheck />} title={tx('Trust', 'اعتبار')} sub={tx('Each line covers only itself', 'هر خط فقط خودش را پوشش می‌دهد')} />
            <ul className="space-y-2">
              {live && <li>{tx('Open public attestations for source-specific evidence.','برای مشاهده شواهد صادرکننده، گواهی‌های عمومی را باز کنید.')}</li>}
              {prov.slice(0, 6).map((p) => (
                <li key={p.key} className="flex items-start gap-2.5">
                  <TrustBadge level={p.level} compact className="mt-0.5 !h-6 !w-6 shrink-0 !justify-center !rounded-full" />
                  <span className="min-w-0 flex-1 leading-tight"><b className="block text-[13px]">{tr(p.label)}</b><span className="block text-[11px] text-fg-navy-500">{tr(TRUST_L[p.level].short)} · {tr(p.authority)}</span></span>
                </li>
              ))}
            </ul>
            <a href={`#/horses/${horse.id}/history`} className="mt-3 inline-block text-xs font-semibold text-fg-sky-700 hover:underline">{tx('Provenance & history', 'منشأ و تاریخچه')} →</a>
          </Card>
          <Card tint="people" className="p-3">
            <PanelHeader phase="people" icon={<Cpu />} title={tx('Identifiers', 'شناسه‌ها')} />
            <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5">{idRows.map(([k, v]) => <Fragment key={k}><dt className="text-xs font-semibold text-fg-navy-500">{k}</dt><dd className="break-all text-end font-mono text-xs font-semibold" dir="ltr">{v}</dd></Fragment>)}</dl>
            {!live && <p className="mt-2.5 flex items-start gap-1.5 text-[11px] text-fg-navy-500"><BookOpen className="mt-0.5 h-3 w-3 shrink-0" />{tr(ids!.book)}</p>}
          </Card>
          {live && <div className="hidden xl:block"><SourceNotes read={sections.notes} fa={lang==='fa'}/></div>}
        </div>
      </div>
    </div>
  );
}
