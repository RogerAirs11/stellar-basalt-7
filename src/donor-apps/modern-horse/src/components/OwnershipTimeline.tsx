import type { HorseOwnershipResponse } from '../../../../contracts/platform';
import type { HorseSection } from '../../../../frontend-kit/useHorseSection';
import { formatPeriodRange, formatShareDelta, formatSharePercent, transitionLabel } from '../../../../frontend-kit/ownershipTimelineLabels';
import { Clock, Users } from 'lucide-react';
import { useI18n } from '../i18n';
import { cn } from '../utils/cn';
import { Pill } from './ui';

export function OwnershipTimeline({ read }: { read: HorseSection<HorseOwnershipResponse> }) {
  const { tx, n, lang, cal } = useI18n();
  const outputCal = cal === 'jalali' ? 'solar_hijri' : 'gregorian';

  if (read.phase === 'loading' || read.phase === 'idle') {
    return (
      <section className="panel p-5" aria-busy="true">
        <div className="h-4 w-48 animate-pulse rounded bg-surface-2" />
        <div className="mt-3 space-y-2.5"><div className="h-16 animate-pulse rounded-xl bg-surface-2/80" /><div className="h-16 animate-pulse rounded-xl bg-surface-2/80" /></div>
      </section>
    );
  }
  if (read.phase === 'error') {
    return (
      <section className="panel flex flex-wrap items-center justify-between gap-3 p-5 text-sm text-fg-red-700" role="status">
        <span>{tx('Unable to load ownership timeline.', 'بارگذاری جدول زمانی مالکیت ناموفق بود.')}</span>
        <button type="button" onClick={read.retry} className="rounded-lg border border-line px-3 py-1.5 font-semibold text-fg-navy-800 hover:bg-surface-2">{tx('Retry', 'تلاش مجدد')}</button>
      </section>
    );
  }

  const data = read.data;
  const periods = data?.periods ?? [];
  const coOwners = data?.current_co_owners ?? [];
  const summary = data?.summary;
  const activeCount = summary?.current_count ?? periods.filter((p) => p.is_current ?? !p.end_value).length;
  const formerCount = summary?.former_count ?? periods.filter((p) => !(p.is_current ?? !p.end_value)).length;
  const declaredPct = summary?.declared_current_share_percent ?? 0;

  if (periods.length === 0 && coOwners.length === 0) {
    return (
      <section className="panel p-6 text-center">
        <Clock className="mx-auto h-7 w-7 text-fg-navy-400" />
        <h3 className="mt-2 font-display text-lg">{tx('No ownership timeline recorded yet', 'هنوز تاریخچه مالکیت ثبت نشده است')}</h3>
        <p className="mt-1 text-sm text-fg-navy-500">{tx('When registry editors record ownership periods, transfers, and share changes, they will appear chronologically here.', 'پس از ثبت دوره‌های مالکیت، انتقال‌ها و تغییرات سهم توسط ویراستاران، تاریخچه زمانی در این بخش نمایش داده می‌شود.')}</p>
      </section>
    );
  }

  return (
    <section className="panel space-y-4 p-4 sm:p-5" aria-label={tx('Ownership timeline', 'جدول زمانی مالکیت')}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-fg-navy-500"><Users className="h-3.5 w-3.5" /><span>{tx('Title & Co-Ownership History', 'تاریخچه مالکیت و سهام')}</span></div>
          <h2 className="mt-1 font-display text-xl">{tx('Ownership Timeline', 'جدول زمانی مالکیت')}</h2>
          <p className="mt-0.5 text-sm text-fg-navy-500">{periods.length > 0 ? tx(`${n(activeCount)} current · ${n(formerCount)} former · recorded title facts (not access permissions).`, `${n(activeCount)} مالک فعلی · ${n(formerCount)} مالک پیشین · سوابق ثبت‌شده مالکیت (نه مجوز دسترسی).`) : tx('Showing current recorded co-owners. Dated start/end transitions have not been entered yet.', 'نمایش مالکان فعلی ثبت‌شده. تاریخ شروع و پایان انتقال‌ها هنوز ثبت نشده است.')}</p>
        </div>
        {periods.length > 0 && <div className="flex flex-wrap gap-2"><Pill tone="green">{tx(`${n(activeCount)} current`, `${n(activeCount)} فعلی`)}</Pill>{formerCount > 0 && <Pill tone="slate">{tx(`${n(formerCount)} former`, `${n(formerCount)} پیشین`)}</Pill>}{declaredPct > 0 && <Pill tone="indigo">{formatSharePercent(declaredPct, lang)}</Pill>}</div>}
      </div>
      {periods.length > 0 && activeCount > 0 && declaredPct > 0 && (
        <div className="space-y-1">
          <div className="h-2 w-full overflow-hidden rounded-full bg-surface-2"><div className={cn('h-full rounded-full transition-all', declaredPct > 100 ? 'bg-red-500' : Math.abs(declaredPct - 100) <= 0.01 ? 'bg-emerald-500' : 'bg-sky-500')} style={{ width: `${Math.min(100, Math.max(0, declaredPct))}%` }} /></div>
          <div className="text-xs text-fg-navy-500">{tx(`${formatSharePercent(declaredPct, lang)} declared across active owners`, `${formatSharePercent(declaredPct, lang)} سهم ثبت‌شده بین مالکان فعلی`)}</div>
        </div>
      )}
      {periods.length > 0 ? (
        <ol className="relative space-y-3 border-s-2 border-line ps-4">
          {periods.map((p) => {
            const isCurrent = p.is_current ?? !p.end_value;
            const deltaText = formatShareDelta(p.share_delta_percent, lang);
            const name = lang === 'fa' ? (p.owner_name_native || p.owner_name_latin || `#${p.owner_person_id}`) : (p.owner_name_latin || p.owner_name_native || `#${p.owner_person_id}`);
            return (
              <li key={p.id} className={cn('relative rounded-xl border p-3.5', isCurrent ? 'border-emerald-500/40 bg-emerald-500/[0.04]' : 'border-line bg-surface')}>
                <span aria-hidden className={cn('absolute -start-[23px] top-4 h-3 w-3 rounded-full ring-4 ring-surface', isCurrent ? 'bg-emerald-500' : 'bg-slate-400')} />
                <div className="flex flex-wrap items-center gap-2">
                  <a href={`#/people/${p.owner_person_id}`} className="font-semibold text-fg-navy-900 underline-offset-2 hover:underline" dir="auto">{name}</a>
                  <Pill tone={isCurrent ? 'green' : 'slate'}>{isCurrent ? tx('Current', 'فعلی') : tx('Former', 'پیشین')}</Pill>
                  <Pill tone="sky">{transitionLabel(p.transition_type, lang)}</Pill>
                  {p.share_percent != null && <Pill tone="indigo">{formatSharePercent(p.share_percent, lang)}</Pill>}
                  {deltaText && <Pill tone={(p.share_delta_percent ?? 0) > 0 ? 'green' : 'red'}>{deltaText}</Pill>}
                </div>
                <div className="mt-1.5 text-sm text-fg-navy-600" dir="auto">{formatPeriodRange(p, lang, outputCal)}</div>
              </li>
            );
          })}
        </ol>
      ) : (
        <ul className="space-y-2.5">
          {coOwners.map((c) => {
            const name = lang === 'fa' ? (c.owner_name_native || c.owner_name_latin || '—') : (c.owner_name_latin || c.owner_name_native || '—');
            return (
              <li key={c.id} className={cn('flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3', c.is_current ? 'border-emerald-500/35 bg-emerald-500/[0.04]' : 'border-line bg-surface')}>
                <div className="flex flex-wrap items-center gap-2">
                  {c.person_id ? <a href={`#/people/${c.person_id}`} className="font-semibold text-fg-navy-900 underline-offset-2 hover:underline" dir="auto">{name}</a> : <span className="font-semibold text-fg-navy-900" dir="auto">{name}</span>}
                  <Pill tone={c.is_current ? 'green' : 'slate'}>{c.is_current ? tx('Current', 'فعلی') : tx('Former', 'پیشین')}</Pill>
                </div>
                {c.share_percent != null && <Pill tone="indigo">{formatSharePercent(c.share_percent, lang)}</Pill>}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
