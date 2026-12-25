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
  formatPrizeToman,
  normalizeRaceLocation,
  parseRacePrizes,
  parseWeekNameFallback,
  racingSeasonLabel,
} from '../../../frontend-kit/racingLabels';
import { raceBadges, raceContext, raceInteger, raceMeetingDate } from '../../../frontend-kit/racingPresentation';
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

function bloodKey(value: string | null | undefined): string {
  const b = (value ?? '').trim().toUpperCase();
  if (b.includes('ARAB')) return 'arab';
  if (b.includes('TURK')) return 'turkmen';
  if (b.includes('THOROUGHBRED') || b === 'TB') return 'thoroughbred';
  if (b.includes('DOKHOON')) return 'dokhoon';
  return 'default';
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
  const activeFilterCount = [location, season, blood, breed, conditionType, status, distance].filter(Boolean).length;
  const hasFilters = activeFilterCount > 0;

  useEffect(() => {
    const abort = new AbortController();
    const { signal } = abort;
    const deadline = setTimeout(() => { setResult({ key, data: null }); abort.abort(); }, 18_000);
    const racing = platform.modules.racing;
    const read = (): Promise<RacingRacesResponse | RacingRaceDetailResponse> => raceId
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

  const totalRaces = data && 'races' in data ? data.total : null;

  return <section className="ra-shell" data-surface="race-archive">
    <header className="ra-hero">
      <div className="ra-hero-copy">
        <span className="ra-eyebrow">{tx('RACING ARCHIVE', 'آرشیو اسب‌دوانی')}</span>
        <h1>{tx('Racing archive', 'آرشیو کورس‌ها')}</h1>
        <p className="ra-hero-sub">{tx('Browse race meetings, conditions, prize pools, and runner entries by track and season.', 'مرور جلسات کورس، شرایط، جوایز و فهرست شرکت‌کنندگان بر اساس میدان و فصل.')}</p>
      </div>
      {!raceId && (
        <div className="ra-hero-stat">
          <small>{tx('total races', 'مجموع کورس‌ها')}</small>
          <strong>{totalRaces === null ? '—' : n(totalRaces)}</strong>
          <span>{hasFilters ? tx(`${n(activeFilterCount)} active`, `${n(activeFilterCount)} فیلتر فعال`) : tx('archived', 'ثبت‌شده')}</span>
        </div>
      )}
    </header>

    <RacingProvenanceNote locale={lang} />

    {raceId ? (
      <div className="ra-back-row">
        <a href="#/sport/sources" className="ra-back-link">← {tx('All races', 'همهٔ کورس‌ها')}</a>
      </div>
    ) : (
      <div className="ra-filter-tray" aria-label={tx('Filter races', 'فیلتر کورس‌ها')}>
        <div className="ra-filter-grid">
          <label className="ra-field">
            <span>{tx('Track', 'میدان')}</span>
            <select value={location} onChange={e => resetFilter(setLocation)(e.target.value)}>
              <option value="">{tx('All tracks', 'همه میدان‌ها')}</option>
              {KNOWN_RACING_LOCATIONS.map(loc => <option key={loc.value} value={loc.value}>{lang === 'fa' ? loc.fa : loc.en}</option>)}
            </select>
          </label>
          <label className="ra-field">
            <span>{tx('Season', 'فصل')}</span>
            <select value={season} onChange={e => resetFilter(setSeason)(e.target.value)}>
              <option value="">{tx('All seasons', 'همه فصل‌ها')}</option>
              {SEASON_OPTIONS.map(s => <option key={s} value={s}>{lang === 'fa' ? RACING_SEASON_LABELS[s]![1] : RACING_SEASON_LABELS[s]![0]}</option>)}
            </select>
          </label>
          <label className="ra-field">
            <span>{tx('Bloodline', 'نژاد')}</span>
            <select value={blood} onChange={e => resetFilter(setBlood)(e.target.value)}>
              <option value="">{tx('All bloodlines', 'همه نژادها')}</option>
              {BLOOD_OPTIONS.map(b => <option key={b} value={b}>{lang === 'fa' ? RACING_BLOOD_LABELS[b]![1] : RACING_BLOOD_LABELS[b]![0]}</option>)}
            </select>
          </label>
          {(!blood || blood === 'ARAB') && (
            <label className="ra-field">
              <span>{tx('Lineage', 'تیره عرب')}</span>
              <select value={breed} onChange={e => resetFilter(setBreed)(e.target.value)}>
                <option value="">{tx('All lineages', 'همه تیره‌ها')}</option>
                {BREED_OPTIONS.map(br => <option key={br} value={br}>{lang === 'fa' ? RACING_BREED_LABELS[br]![1] : RACING_BREED_LABELS[br]![0]}</option>)}
              </select>
            </label>
          )}
          <label className="ra-field">
            <span>{tx('Class', 'کلاس / شرایط')}</span>
            <select value={conditionType} onChange={e => resetFilter(setConditionType)(e.target.value)}>
              <option value="">{tx('All classes', 'همه کلاس‌ها')}</option>
              {CONDITION_OPTIONS.map(ct => <option key={ct} value={ct}>{lang === 'fa' ? RACING_CONDITION_TYPE_LABELS[ct]![1] : RACING_CONDITION_TYPE_LABELS[ct]![0]}</option>)}
            </select>
          </label>
          <label className="ra-field">
            <span>{tx('Distance', 'مسافت')}</span>
            <select value={distance} onChange={e => resetFilter(setDistance)(e.target.value)}>
              <option value="">{tx('All distances', 'همه مسافت‌ها')}</option>
              {DISTANCES.map(d => <option key={d} value={String(d)}>{n(d)} {tx('m', 'متر')}</option>)}
            </select>
          </label>
          <label className="ra-field">
            <span>{tx('Status', 'وضعیت')}</span>
            <select value={status} onChange={e => resetFilter(setStatus)(e.target.value)}>
              <option value="">{tx('All statuses', 'همه وضعیت‌ها')}</option>
              {STATUS_OPTIONS.map(st => <option key={st} value={st}>{lang === 'fa' ? RACING_STATUS_LABELS[st]![1] : RACING_STATUS_LABELS[st]![0]}</option>)}
            </select>
          </label>
        </div>
        {hasFilters && (
          <div className="ra-filter-actions">
            <button type="button" className="ra-clear-btn" onClick={() => { setLocation(''); setSeason(''); setBlood(''); setBreed(''); setConditionType(''); setDistance(''); setStatus(''); changePage(0); }}>
              {tx('Clear filters', 'پاک کردن فیلترها')} ({n(activeFilterCount)})
            </button>
          </div>
        )}
      </div>
    )}

    {data === undefined ? <p className="ra-state" role="status">{tx('Loading…', 'در حال بارگذاری…')}</p>
      : !data ? <div className="ra-state is-error" role="alert"><p>{tx('Could not load the racing archive.', 'آرشیو کورس‌ها بارگذاری نشد.')}</p><button type="button" className="race-retry" onClick={() => refresh(v => v + 1)}>{tx('Try again', 'تلاش دوباره')}</button></div>
      : 'races' in data ? <>
        {!meetingGroups.length && <p className="ra-state" role="status">{tx('No races in this archive window.', 'در این بخش از آرشیو کورسی یافت نشد.')}</p>}
        <div className="ra-groups">
          {meetingGroups.map(group => <section key={group.key} className="race-meeting-group">
            <header className="race-meeting-head">
              <div className="ra-meeting-title">
                <h2 dir="auto">{group.title}</h2>
              </div>
              <div className="race-meeting-meta">
                {group.dateText && <time className="ra-meeting-date" dir="ltr" dateTime={group.dateIso ?? undefined}>{group.dateText}</time>}
                <span className="ra-meeting-count">{n(group.races.length)} {tx('races', 'کورس')}</span>
              </div>
            </header>
            <div className="ra-card-list">
              {group.races.map(r => {
                const ctx = raceContext(r, lang, cal);
                const badges = raceBadges(r, lang);
                const statusBadge = badges.find(b => b.key === 'status');
                const metaBadges = badges.filter(b => b.key !== 'status');
                const roundNum = raceInteger(r.round_no);
                const distNum = raceInteger(r.distance_m);
                const firstPrize = parseRacePrizes(r.prizes).find(e => e.rank === 1);
                const bKey = bloodKey(r.blood);
                return (
                  <a
                    key={r.race_id}
                    className="ra-card"
                    data-blood={bKey}
                    data-status={statusBadge?.tone ?? 'neutral'}
                    href={`#/sport/sources/${encodeURIComponent(r.race_id)}`}
                  >
                    <div className="ra-card-slot">
                      <span className="ra-round">{roundNum !== null ? `${tx('R', 'دور ')}${n(roundNum)}` : '—'}</span>
                      <strong className="ra-dist">{distNum !== null ? `${n(distNum)} ${tx('m', 'م')}` : '—'}</strong>
                    </div>

                    <div className="ra-card-main">
                      <div className="ra-card-title-row">
                        <b dir="auto">{ctx.meeting || tx('Race meeting', 'جلسه کورس')}</b>
                        {statusBadge && (
                          <span className="ra-status" data-tone={statusBadge.tone ?? 'neutral'}>
                            {statusBadge.label}
                          </span>
                        )}
                      </div>
                      {metaBadges.length > 0 && (
                        <div className="ra-card-meta">
                          {metaBadges.map((b, idx) => (
                            <span key={b.key} className="ra-meta-item">
                              {idx > 0 && <span className="ra-sep" aria-hidden="true">·</span>}
                              <span>{b.label}</span>
                            </span>
                          ))}
                        </div>
                      )}
                      {ctx.className && (
                        <div className="ra-card-class">
                          <bdi>{ctx.className}</bdi>
                        </div>
                      )}
                    </div>

                    <div className="ra-card-stats">
                      {firstPrize ? (
                        <div className="ra-prize-box">
                          <small>{tx('1st prize', 'جایزه اول')}</small>
                          <strong>{formatPrizeToman(firstPrize.amount, lang)}</strong>
                        </div>
                      ) : (
                        <div className="ra-prize-box is-empty">
                          <small>{tx('Prize', 'جایزه')}</small>
                          <strong>—</strong>
                        </div>
                      )}
                      <div className="ra-counts">
                        {r.entries_count != null && <span><b>{n(r.entries_count)}</b> {tx('ent.', 'ورودی')}</span>}
                        {r.starters_count != null && <span><b>{n(r.starters_count)}</b> {tx('st.', 'استارت')}</span>}
                        {r.primary_video_url && <span className="ra-media-flag">▶ {tx('Video', 'ویدیو')}</span>}
                        {r.photo_finish_url && <span className="ra-media-flag">{tx('Photo', 'فتوفینیش')}</span>}
                      </div>
                    </div>
                  </a>
                );
              })}
            </div>
          </section>)}
        </div>
        <nav className="ra-pager" aria-label={tx('Archive pages', 'صفحات آرشیو')}>
          <button type="button" disabled={!page} onClick={() => changePage(page - 1)}>{tx('Previous', 'قبلی')}</button>
          <span className="ra-page-num" dir="ltr">{n(page + 1)} / {n(Math.max(1, Math.ceil(data.total / 20)))}</span>
          <button type="button" disabled={(page + 1) * 20 >= data.total} onClick={() => changePage(page + 1)}>{tx('Next', 'بعدی')}</button>
        </nav>
      </> : <>
        <div className="ra-detail-head"><RaceHeading race={data.race} locale={lang} calendar={cal} /></div>
        <RaceMediaBar race={data.race} assets={data.media_assets} locale={lang} />
        <RaceDopingPanel cases={data.doping_cases} locale={lang} showHorse />
        <RacePrizeTable prizesJson={data.race.prizes} locale={lang} />
        {!data.results.length ? <p className="ra-state">{tx('No entries are available for this race.', 'ورودی‌ای برای این کورس در آرشیو موجود نیست.')}</p>
          : <RacingEntries locale={lang} rows={data.results} horseHref={id => `#/horses/${id}`} dopingCases={data.doping_cases} />}
      </>}
  </section>;
}
