import { useEffect, useState } from 'react';
import type { PlatformClient, RacingRacesResponse, RacingRaceDetailResponse } from '../../../contracts/platform';
import { RaceHeading, RacingEntries, RacingProvenanceNote } from '../../../frontend-kit/RacingRecord';
import { useI18n } from './i18n';

export default function RaceArchive({ platform, raceId }: { platform: PlatformClient; raceId?: string }) {
  const { tx, n, lang, cal } = useI18n();
  const [page, changePage] = useState(0);
  const [retry, refresh] = useState(0);
  const key = raceId ? `race:${raceId}:${retry}` : `list:${page}:${retry}`;
  const [result, setResult] = useState<{ key: string; data: RacingRacesResponse | RacingRaceDetailResponse | null }>();
  const data = result?.key === key ? result.data : undefined;
  useEffect(() => {
    const abort = new AbortController();
    const { signal } = abort;
    const deadline = setTimeout(() => { setResult({ key, data: null }); abort.abort(); }, 18_000);
    const racing = platform.modules.racing;
    const read = () => raceId ? racing.race(raceId, { signal }) : racing.races({ offset: page * 20, limit: 20 }, { signal });
    void Promise.resolve().then(read).then(value => {
      if (signal.aborted) return;
      if (raceId ? !('race' in value) || value.race.race_id !== raceId || !Array.isArray(value.results) : !('races' in value) || !Array.isArray(value.races)) {
        throw new Error('Mismatched race archive response');
      }
      setResult({ key, data: value });
    }).catch(() => { if (!signal.aborted) setResult({ key, data: null }); }).finally(() => clearTimeout(deadline));
    return () => { clearTimeout(deadline); abort.abort(); };
  }, [platform, raceId, page, key]);
  return <section className="panel space-y-3 p-3" data-surface="race-archive">
    <h1>{tx('Racing archive', 'آرشیو کورس‌ها')}</h1>
    <RacingProvenanceNote locale={lang} />
    {raceId && <a href="#/sport/sources" className="underline">{tx('All races', 'همهٔ کورس‌ها')}</a>}
    {data === undefined ? <p role="status">{tx('Loading…', 'در حال بارگذاری…')}</p>
      : !data ? <div role="alert"><p>{tx('Could not load the racing archive.', 'آرشیو کورس‌ها بارگذاری نشد.')}</p><button type="button" className="race-retry" onClick={() => refresh(v => v + 1)}>{tx('Try again', 'تلاش دوباره')}</button></div>
      : 'races' in data ? <>
        {!data.races.length && <p role="status">{tx('No races in this archive window.', 'در این بخش از آرشیو کورسی یافت نشد.')}</p>}
        {data.races.map(r => <a key={r.race_id} className="race-heading rounded-xl border border-line p-3" href={`#/sport/sources/${encodeURIComponent(r.race_id)}`}><RaceHeading race={r} locale={lang} calendar={cal} /></a>)}
        <nav className="flex items-center gap-3" aria-label={tx('Archive pages', 'صفحات آرشیو')}>
          <button type="button" disabled={!page} onClick={() => changePage(page - 1)}>{tx('Previous', 'قبلی')}</button>
          <bdi>{n(page + 1)} / {n(Math.max(1, Math.ceil(data.total / 20)))}</bdi>
          <button type="button" disabled={(page + 1) * 20 >= data.total} onClick={() => changePage(page + 1)}>{tx('Next', 'بعدی')}</button>
        </nav>
      </> : <>
        <div className="race-heading rounded-xl border border-line p-3"><RaceHeading race={data.race} locale={lang} calendar={cal} /></div>
        {!data.results.length ? <p>{tx('No entries are available for this race.', 'ورودی‌ای برای این کورس در آرشیو موجود نیست.')}</p>
          : <RacingEntries locale={lang} rows={data.results} horseHref={id => `#/horses/${id}`} />}
      </>}
  </section>;
}
