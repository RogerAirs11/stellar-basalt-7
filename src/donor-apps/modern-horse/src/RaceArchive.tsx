import { useEffect, useMemo, useState } from 'react';
import type { PlatformClient, RacingRaceRecord, RacingRacesResponse, RacingRaceDetailResponse } from '../../../contracts/platform';
import { RaceDopingPanel, RaceHeading, RaceMediaBar, RacePrizeTable, RacingEntries, RacingProvenanceNote } from '../../../frontend-kit/RacingRecord';
import {
  KNOWN_RACING_LOCATIONS,
  RACING_BLOOD_LABELS,
  RACING_BREED_LABELS,
  RACING_CONDITION_TYPE_LABELS,
  RACING_SEASON_LABELS,
  RACING_STATUS_LABELS,
  normalizeRaceLocation,
  parseWeekNameFallback,
  racingSeasonLabel,
} from '../../../frontend-kit/racingLabels';
import { raceInteger, raceMeetingDate } from '../../../frontend-kit/racingPresentation';
import { useI18n } from './i18n';

const DISTANCES = [1000, 1100, 1200, 1400, 1450, 1500, 1550, 1600, 1650, 1700, 1800, 2500];
const BLOOD_OPTIONS = ['ARAB', 'TURKMEN', 'DOKHOON', 'THOROUGHBRED'] as const;
const BREED_OPTIONS = ['KHALES', 'YEK_SAR', 'DO_SAR'] as const;
const CONDITION_OPTIONS = ['MAIDEN', 'HANDICAP', 'RATED_CONDITION', 'CONDITION_STAKES', 'WINNER', 'RESTRICTED'] as const;
const SEASON_OPTIONS = ['SPRING', 'SUMMER', 'FALL', 'WINTER'] as const;
const STATUS_OPTIONS = ['DONE', 'PUBLISHING'] as const;

interface MeetingGroup {
  key: string;
  title: string;
  dateIso: string | null;
  dateText: string | null;
  races: RacingRaceRecord[];
}

export default function RaceArchive({ platform, raceId }: { platform: PlatformClient; raceId?: string }) {
  const { tx, n, lang, cal } = useI18n();
  const [page, changePage] = useState(0);
  const [retry, refresh] = useState(0);
  const [location, setLocation] = useState('');
  const [season, setSeason] = useState('');
  const [blood, setBlood] = useState('');
  const [breed, setBreed] = useState('');
  const [conditionType, setConditionType] = useState('');
  const [status, setStatus] = useState('');
  const [distance, setDistance] = useState('');
  const key = raceId
    ? `race:${raceId}:${retry}`
    : `list:${page}:${location}:${season}:${blood}:${breed}:${conditionType}:${status}:${distance}:${retry}`;
  const [result, setResult] = useState<{ key: string; data: RacingRacesResponse | RacingRaceDetailResponse | null }>();
  const data = result?.key === key ? result.data : undefined;
  const resetFilter = (setter: (v: string) => void) => (v: string) => { setter(v); changePage(0); };
  const hasFilters = Boolean(location || season || blood || breed || conditionType || status || distance);

  useEffect(() => {
    const abort = new AbortController();
    const { signal } = abort;
    const deadline = setTimeout(() => { setResult({ key, data: null }); abort.abort(); }, 18_000);
    const racing = platform.modules.racing;
    const read = () => raceId
      ? racing.race(raceId, { signal })
      : racing.races({
          offset: page * 20,
          limit: 20,
          location: location || undefined,
          season: season || undefined,
          blood: blood || undefined,
          breed: breed || undefined,
          conditionType: conditionType || undefined,
          status: status || undefined,
          distanceM: distance ? Number(distance) : undefined,
        }, { signal });
    void Promise.resolve().then(read).then(value => {
      if (signal.aborted) return;
      if (raceId ? !('race' in value) || value.race.race_id !== raceId || !Array.isArray(value.results) : !('races' in value) || !Array.isArray(value.races)) {
        throw new Error('Mismatched race archive response');
      }
      setResult({ key, data: value });
    }).catch(() => { if (!signal.aborted) setResult({ key, data: null }); }).finally(() => clearTimeout(deadline));
    return () => { clearTimeout(deadline); abort.abort(); };
  }, [platform, raceId, page, location, season, blood, breed, conditionType, status, distance, key]);

  // Group races by Track · Season · Week · Date and order rounds ascending (asbdavani standard).
  const meetingGroups = useMemo<MeetingGroup[]>(() => {
    if (!data || !('races' in data)) return [];
    const map = new Map<string, MeetingGroup>();
    for (const r of data.races) {
      const fallback = (!r.location || raceInteger(r.week_number) === null) ? parseWeekNameFallback(r.week_name) : { weekNumber: null, location: null, year: null };
      const loc = normalizeRaceLocation(r.location || fallback.location || '', lang);
      const weekNum = raceInteger(r.week_number) ?? fallback.weekNumber;
      const sea = racingSeasonLabel(r.season, lang) || '';
      const date = raceMeetingDate(r.week_date, lang, cal);
      const groupKey = r.week_id || `${loc}|${sea}|${weekNum ?? ''}|${date?.iso ?? ''}|${r.week_name ?? ''}`;
      const titleParts = [
        loc,
        weekNum !== null ? `${tx('Week', 'هفته')} ${n(weekNum)}` : (r.week_name?.trim() || ''),
        sea,
      ].filter(Boolean);
      const title = titleParts.join(' · ') || tx('Race meeting', 'جلسه کورس');
      let grp = map.get(groupKey);
      if (!grp) {
        grp = { key: groupKey, title, dateIso: date?.iso ?? null, dateText: date?.text ?? null, races: [] };
        map.set(groupKey, grp);
      }
      grp.races.push(r);
    }
    const groups = [...map.values()];
    for (const g of groups) {
      g.races.sort((a, b) => {
        const ra = raceInteger(a.round_no) ?? 999;
        const rb = raceInteger(b.round_no) ?? 999;
        return ra !== rb ? ra - rb : a.race_id.localeCompare(b.race_id);
      });
    }
    return groups;
  }, [data, lang, cal, n, tx]);

  const selectCls = 'min-h-9 rounded-lg border border-line bg-surface px-2 py-1 text-xs';
  return <section className="panel space-y-3 p-3" data-surface="race-archive">
    <h1>{tx('Racing archive', 'آرشیو کورس‌ها')}</h1>
    <RacingProvenanceNote locale={lang} />
    {raceId ? <a href="#/sport/sources" className="underline">{tx('All races', 'همهٔ کورس‌ها')}</a> : (
      <div className="flex flex-wrap items-center gap-2" aria-label={tx('Filter races', 'فیلتر کورس‌ها')}>
        <select className={selectCls} value={location} onChange={e => resetFilter(setLocation)(e.target.value)} aria-label={tx('Track', 'میدان')}>
          <option value="">{tx('All tracks', 'همه میدان‌ها')}</option>
          {KNOWN_RACING_LOCATIONS.map(loc => <option key={loc.value} value={loc.value}>{lang === 'fa' ? loc.fa : loc.en}</option>)}
        </select>
        <select className={selectCls} value={season} onChange={e => resetFilter(setSeason)(e.target.value)} aria-label={tx('Season', 'فصل')}>
          <option value="">{tx('All seasons', 'همه فصل‌ها')}</option>
          {SEASON_OPTIONS.map(s => <option key={s} value={s}>{lang === 'fa' ? RACING_SEASON_LABELS[s]![1] : RACING_SEASON_LABELS[s]![0]}</option>)}
        </select>
        <select className={selectCls} value={blood} onChange={e => resetFilter(setBlood)(e.target.value)} aria-label={tx('Bloodline', 'نژاد / گروه نژادی')}>
          <option value="">{tx('All bloodlines', 'همه نژادها')}</option>
          {BLOOD_OPTIONS.map(b => <option key={b} value={b}>{lang === 'fa' ? RACING_BLOOD_LABELS[b]![1] : RACING_BLOOD_LABELS[b]![0]}</option>)}
        </select>
        {(!blood || blood === 'ARAB') && (
          <select className={selectCls} value={breed} onChange={e => resetFilter(setBreed)(e.target.value)} aria-label={tx('Arabian lineage', 'تیره عرب')}>
            <option value="">{tx('All lineages', 'همه تیره‌ها')}</option>
            {BREED_OPTIONS.map(br => <option key={br} value={br}>{lang === 'fa' ? RACING_BREED_LABELS[br]![1] : RACING_BREED_LABELS[br]![0]}</option>)}
          </select>
        )}
        <select className={selectCls} value={conditionType} onChange={e => resetFilter(setConditionType)(e.target.value)} aria-label={tx('Class / conditions', 'کلاس / شرایط')}>
          <option value="">{tx('All classes', 'همه کلاس‌ها')}</option>
          {CONDITION_OPTIONS.map(ct => <option key={ct} value={ct}>{lang === 'fa' ? RACING_CONDITION_TYPE_LABELS[ct]![1] : RACING_CONDITION_TYPE_LABELS[ct]![0]}</option>)}
        </select>
        <select className={selectCls} value={distance} onChange={e => resetFilter(setDistance)(e.target.value)} aria-label={tx('Distance', 'مسافت')}>
          <option value="">{tx('All distances', 'همه مسافت‌ها')}</option>
          {DISTANCES.map(d => <option key={d} value={String(d)}>{n(d)} {tx('m', 'متر')}</option>)}
        </select>
        <select className={selectCls} value={status} onChange={e => resetFilter(setStatus)(e.target.value)} aria-label={tx('Status', 'وضعیت')}>
          <option value="">{tx('All statuses', 'همه وضعیت‌ها')}</option>
          {STATUS_OPTIONS.map(st => <option key={st} value={st}>{lang === 'fa' ? RACING_STATUS_LABELS[st]![1] : RACING_STATUS_LABELS[st]![0]}</option>)}
        </select>
        {hasFilters && <button type="button" className="min-h-9 rounded-lg border border-line px-2.5 text-xs" onClick={() => { setLocation(''); setSeason(''); setBlood(''); setBreed(''); setConditionType(''); setDistance(''); setStatus(''); changePage(0); }}>{tx('Clear', 'پاک کردن')}</button>}
      </div>
    )}
    {data === undefined ? <p role="status">{tx('Loading…', 'در حال بارگذاری…')}</p>
      : !data ? <div role="alert"><p>{tx('Could not load the racing archive.', 'آرشیو کورس‌ها بارگذاری نشد.')}</p><button type="button" className="race-retry" onClick={() => refresh(v => v + 1)}>{tx('Try again', 'تلاش دوباره')}</button></div>
      : 'races' in data ? <>
        {!meetingGroups.length && <p role="status">{tx('No races in this archive window.', 'در این بخش از آرشیو کورسی یافت نشد.')}</p>}
        <div className="space-y-3">
          {meetingGroups.map(group => <section key={group.key} className="race-meeting-group">
            <header className="race-meeting-head">
              <h2 dir="auto">{group.title}</h2>
              <span className="race-meeting-meta">
                {group.dateText && <time dateTime={group.dateIso ?? undefined}>{group.dateText}</time>}
                <span>{n(group.races.length)} {tx('races', 'کورس')}</span>
              </span>
            </header>
            {group.races.map(r => <a key={r.race_id} className="race-heading rounded-xl border border-line p-3" href={`#/sport/sources/${encodeURIComponent(r.race_id)}`}>
              <RaceHeading race={r} locale={lang} calendar={cal} showPrizes />
              {(r.entries_count != null || r.starters_count != null || r.decided_count != null) && (
                <span className="race-meta opacity-80">
                  {r.entries_count != null && <span>{n(r.entries_count)} {tx('entries', 'ورودی')}</span>}
                  {r.starters_count != null && <span>{n(r.starters_count)} {tx('starters', 'استارت‌کننده')}</span>}
                  {r.decided_count != null && r.decided_count > 0 && <span>{tx('Finalized', 'نهایی')}</span>}
                  {r.primary_video_url && <span className="race-media-tag">▶ {tx('Video', 'ویدیو')}</span>}
                  {r.photo_finish_url && <span className="race-media-tag">{tx('Photo finish', 'فتوفینیش')}</span>}
                </span>
              )}
            </a>)}
          </section>)}
        </div>
        <nav className="flex items-center gap-3" aria-label={tx('Archive pages', 'صفحات آرشیو')}>
          <button type="button" disabled={!page} onClick={() => changePage(page - 1)}>{tx('Previous', 'قبلی')}</button>
          <bdi>{n(page + 1)} / {n(Math.max(1, Math.ceil(data.total / 20)))}</bdi>
          <button type="button" disabled={(page + 1) * 20 >= data.total} onClick={() => changePage(page + 1)}>{tx('Next', 'بعدی')}</button>
        </nav>
      </> : <>
        <div className="race-heading rounded-xl border border-line p-3"><RaceHeading race={data.race} locale={lang} calendar={cal} /></div>
        <RaceMediaBar race={data.race} assets={data.media_assets} locale={lang} />
        <RaceDopingPanel cases={data.doping_cases} locale={lang} showHorse />
        <RacePrizeTable prizesJson={data.race.prizes} locale={lang} />
        {!data.results.length ? <p>{tx('No entries are available for this race.', 'ورودی‌ای برای این کورس در آرشیو موجود نیست.')}</p>
          : <RacingEntries locale={lang} rows={data.results} horseHref={id => `#/horses/${id}`} dopingCases={data.doping_cases} />}
      </>}
  </section>;
}
