import { useEffect, useRef, useState } from 'react';
import { ArrowUp, ArrowUpRight, ChevronLeft, ChevronRight, RotateCcw, Search, SlidersHorizontal } from 'lucide-react';
import { useI18n } from '../i18n';
import { inputCls } from '../components/ui';
import { cn } from '../utils/cn';
import type { RegistryBrowseResponse } from '../../../../contracts/platform';
import { createFetchPlatformTransport, createPlatformClient } from '../../../../frontend-kit/platformClient';
import {
  BREED_OPTIONS,
  SEX_OPTIONS,
  breedToneColor,
  coatMeta,
  formatHorseBreed,
  formatHorseSex,
  sexGlyph,
  sexKindOf,
  useRegistryFacets,
} from '../registryOptions';

const client = createPlatformClient({
  transport: createFetchPlatformTransport((url, init) => fetch(url, { ...init, cache: 'no-store', credentials: 'omit' })),
});
const digits = (s: string) => s.replace(/[۰-۹٠-٩]/g, (c) => String(c.charCodeAt(0) % 16));
const PAGE_SIZE = 25;

const fields = [
  ['name', 'Horse name', 'نام اسب'],
  ['register', 'Registration number', 'شماره ثبت'],
  ['id', 'Registry ID', 'شناسه سامانه'],
  ['breed', 'Breed', 'نژاد'],
  ['sex', 'Sex', 'جنس'],
  ['color', 'Colour (exact)', 'رنگ (دقیق)'],
  ['owner', 'Owner', 'مالک'],
  ['breeder', 'Breeder', 'پرورش‌دهنده'],
  ['sire', 'Sire', 'پدر'],
  ['dam', 'Dam', 'مادر'],
  ['yearFrom', 'Birth year from', 'تولد از سال میلادی'],
  ['yearTo', 'Birth year to', 'تولد تا سال میلادی'],
] as const;

const flags = [
  ['hasSire', 'Recorded sire', 'پدر ثبت‌شده'],
  ['hasDam', 'Recorded dam', 'مادر ثبت‌شده'],
  ['isSport', 'Sport horse', 'اسب ورزشی'],
  ['isImported', 'Imported', 'وارداتی'],
] as const;

function sexToneClasses(kind: ReturnType<typeof sexKindOf>) {
  if (kind === 'male') return 'bg-blue-100 text-[#2563a1] ring-1 ring-blue-500/20 dark:bg-blue-950/60 dark:text-blue-300 dark:ring-blue-400/25';
  if (kind === 'female') return 'bg-rose-100 text-[#b23d68] ring-1 ring-rose-500/20 dark:bg-rose-950/60 dark:text-rose-300 dark:ring-rose-400/25';
  if (kind === 'gelding') return 'bg-amber-100 text-[#9a520c] ring-1 ring-amber-500/25 dark:bg-amber-950/60 dark:text-amber-300 dark:ring-amber-400/25';
  return 'bg-surface-2 text-fg-navy-500 ring-1 ring-line';
}

function SearchPager({
  offset,
  count,
  total,
  prevOffset,
  nextOffset,
  link,
  position,
  onScrollTop,
}: {
  offset: number;
  count: number;
  total: number;
  prevOffset: number | null;
  nextOffset: number | null;
  link: (start: number) => string;
  position: 'top' | 'bottom';
  onScrollTop?: () => void;
}) {
  const { tx, n } = useI18n();
  const page = Math.floor(offset / PAGE_SIZE) + 1;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const from = count ? offset + 1 : 0;
  const to = count ? offset + count : 0;
  const rangeText = count ? `${n(from)}–${n(to)}` : n(0);

  if (position === 'top') {
    return (
      <div
        className="flex items-center justify-between gap-2 rounded-2xl border border-line bg-surface/95 px-3 py-2 text-xs shadow-sm"
        role="status"
      >
        <div className="min-w-0 leading-tight">
          <div className="font-bold text-fg-navy-900 tabular-nums">
            {count ? `${rangeText} ${tx('of', 'از')} ${n(total)}` : tx('No public records', 'سابقه‌ای یافت نشد')}
          </div>
          {count > 0 && (
            <div className="mt-0.5 text-[11px] text-fg-navy-500 tabular-nums">
              {tx('Page', 'صفحه')} {n(page)} {tx('of', 'از')} {n(pages)}
            </div>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {prevOffset !== null ? (
            <a
              href={link(prevOffset)}
              aria-label={tx('Previous page', 'صفحه قبلی')}
              className="inline-flex h-10 min-w-10 items-center justify-center rounded-xl border border-line bg-field px-2.5 font-semibold text-fg-navy-800 transition hover:bg-surface-2 active:scale-95"
            >
              <ChevronLeft className="h-4 w-4 rtl:rotate-180" />
            </a>
          ) : (
            <span
              aria-disabled="true"
              className="inline-flex h-10 min-w-10 items-center justify-center rounded-xl border border-line/60 bg-surface-2/60 px-2.5 text-fg-navy-400 opacity-50"
            >
              <ChevronLeft className="h-4 w-4 rtl:rotate-180" />
            </span>
          )}
          {nextOffset !== null ? (
            <a
              href={link(nextOffset)}
              aria-label={tx('Next page', 'صفحه بعدی')}
              className="inline-flex h-10 min-w-10 items-center justify-center rounded-xl border border-line bg-field px-2.5 font-semibold text-fg-navy-800 transition hover:bg-surface-2 active:scale-95"
            >
              <ChevronRight className="h-4 w-4 rtl:rotate-180" />
            </a>
          ) : (
            <span
              aria-disabled="true"
              className="inline-flex h-10 min-w-10 items-center justify-center rounded-xl border border-line/60 bg-surface-2/60 px-2.5 text-fg-navy-400 opacity-50"
            >
              <ChevronRight className="h-4 w-4 rtl:rotate-180" />
            </span>
          )}
        </div>
      </div>
    );
  }

  return (
    <nav
      aria-label={tx('Pagination', 'صفحه‌بندی نتایج')}
      className="rounded-2xl border border-line bg-surface p-2.5 shadow-sm"
    >
      <div className="mb-2 flex items-center justify-between gap-2 px-1 text-[11px] text-fg-navy-500">
        <span className="font-semibold text-fg-navy-800 tabular-nums">
          {rangeText} <span className="font-normal text-fg-navy-500">{tx('of', 'از')}</span> {n(total)}
        </span>
        <span className="tabular-nums">
          {tx('Page', 'صفحه')} <b className="text-fg-navy-800">{n(page)}</b> / {n(pages)}
        </span>
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
        {prevOffset !== null ? (
          <a
            href={link(prevOffset)}
            className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-line bg-field px-3 text-sm font-semibold text-fg-navy-800 transition hover:bg-surface-2 active:scale-[0.98]"
          >
            <ChevronLeft className="h-4 w-4 shrink-0 rtl:rotate-180" />
            <span>{tx('Previous', 'قبلی')}</span>
          </a>
        ) : (
          <span
            aria-disabled="true"
            className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-line/60 bg-surface-2/50 px-3 text-sm font-semibold text-fg-navy-400 opacity-55"
          >
            <ChevronLeft className="h-4 w-4 shrink-0 rtl:rotate-180" />
            <span>{tx('Previous', 'قبلی')}</span>
          </span>
        )}
        <button
          type="button"
          onClick={onScrollTop}
          title={tx('Back to top', 'بازگشت به بالا')}
          aria-label={tx('Back to top', 'بازگشت به بالا')}
          className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-line bg-surface-2 text-fg-navy-700 transition hover:bg-field active:scale-95"
        >
          <ArrowUp className="h-4 w-4" />
        </button>
        {nextOffset !== null ? (
          <a
            href={link(nextOffset)}
            className="btn-gold inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl px-3 text-sm font-bold text-white transition active:scale-[0.98]"
          >
            <span>{tx('Next', 'بعدی')}</span>
            <ChevronRight className="h-4 w-4 shrink-0 rtl:rotate-180" />
          </a>
        ) : (
          <span
            aria-disabled="true"
            className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-line/60 bg-surface-2/50 px-3 text-sm font-semibold text-fg-navy-400 opacity-55"
          >
            <span>{tx('Next', 'بعدی')}</span>
            <ChevronRight className="h-4 w-4 shrink-0 rtl:rotate-180" />
          </span>
        )}
      </div>
    </nav>
  );
}

export default function NationalSearch({ query }: { query: URLSearchParams }) {
  const { tx, lang, n } = useI18n();
  const facets = useRegistryFacets();
  const scrollerRef = useRef<HTMLDivElement>(null);

  const params = new URLSearchParams();
  for (const [k] of [...fields, ...flags]) {
    let v = query.get(k)?.trim() || '';
    if (['id', 'yearFrom', 'yearTo', 'register'].includes(k)) v = digits(v);
    if (v) params.set(k, v);
  }
  const sort = query.get('sort') || 'name';
  const dir = query.get('dir') === 'desc' ? 'desc' : 'asc';
  const offset = Number(query.get('offset') || 0);
  const from = Number(params.get('yearFrom'));
  const to = Number(params.get('yearTo'));
  const invalid =
    !Number.isSafeInteger(offset) ||
    offset < 0 ||
    offset > 1000000 ||
    !['id', 'name', 'year', 'breed'].includes(sort) ||
    ['yearFrom', 'yearTo'].some((k) => params.has(k) && (!/^\d{4}$/.test(params.get(k)!) || Number(params.get(k)) < 1500)) ||
    Boolean(from && to && from > to) ||
    Boolean(params.has('id') && !/^#?[1-9]\d{0,15}$/.test(params.get('id')!));

  params.set('sort', sort);
  params.set('dir', dir);
  params.set('lang', lang);
  params.set('limit', String(PAGE_SIZE));
  params.set('offset', String(offset));
  const key = params.toString();

  const hasActiveFilters = [...fields, ...flags].some(([k]) => params.has(k));
  const [formOpen, setFormOpen] = useState(() => !hasActiveFilters || (typeof window !== 'undefined' && window.innerWidth >= 640));
  const [attempt, retry] = useState(0);
  const [result, set] = useState<{ key: string; data: RegistryBrowseResponse | null }>();

  useEffect(() => {
    if (invalid) { setFormOpen(true); return; }
    const controller = new AbortController();
    let current = true;
    const timeout = setTimeout(() => controller.abort(), 20000);
    set(undefined);
    client.registry
      .browse(Object.fromEntries(new URLSearchParams(key)), { signal: controller.signal })
      .then((data) => {
        if (
          !Array.isArray(data.rows) ||
          !Number.isSafeInteger(data.total) ||
          data.offset !== offset ||
          data.rows.some((r) => !Number.isSafeInteger(r.id) || r.id <= 0)
        ) {
          throw Error('Invalid page');
        }
        if (current) set({ key, data });
      })
      .catch(() => {
        if (current) set({ key, data: null });
      })
      .finally(() => clearTimeout(timeout));
    return () => {
      current = false;
      clearTimeout(timeout);
      controller.abort();
    };
  }, [key, invalid, offset, attempt]);

  // Smooth scroll back to top whenever page offset changes
  useEffect(() => {
    scrollerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  }, [offset]);

  const data = result?.key === key ? result.data : undefined;
  const curBreed = params.get('breed') || '';
  const curSex = params.get('sex') || '';

  const activeSummary = [
    params.get('name'),
    curBreed ? formatHorseBreed(curBreed, lang) : '',
    curSex ? formatHorseSex(curSex, null, lang) : '',
    params.get('owner'),
    params.get('breeder'),
    params.get('sire'),
    params.get('dam'),
    params.get('register'),
    params.get('id') ? `#${params.get('id')}` : '',
    params.get('yearFrom') || params.get('yearTo')
      ? `${params.get('yearFrom') || '…'}–${params.get('yearTo') || '…'}`
      : '',
  ].filter(Boolean);

  function link(start: number) {
    const p = new URLSearchParams(query);
    p.set('offset', String(start));
    return '#/horses/advanced?' + p;
  }

  function scrollTop() {
    scrollerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  }

  return (
    <div ref={scrollerRef} className="thin-scroll h-full overflow-auto p-3 pb-24 sm:p-5 sm:pb-10" key={key}>
      <div className="mx-auto max-w-[1680px] space-y-3 sm:space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <a className="inline-flex items-center gap-1 text-xs font-semibold text-fg-sky-700 hover:underline" href="#/horses">
              <ChevronLeft className="h-3.5 w-3.5 rtl:rotate-180" />
              <span>{tx('Return to quick search', 'بازگشت به جست‌وجوی سریع')}</span>
            </a>
            <h1 className="mt-0.5 font-display text-xl font-bold leading-tight text-fg-navy-900 sm:text-2xl">
              {tx('National registry search', 'جست‌وجوی سراسری اسب‌ها')}
            </h1>
          </div>
          {hasActiveFilters && (
            <button
              type="button"
              aria-expanded={formOpen}
              onClick={() => setFormOpen((v) => !v)}
              className={cn(
                'inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition active:scale-95 sm:hidden',
                formOpen
                  ? 'border-sky-400 bg-sky-100/80 text-fg-sky-900'
                  : 'border-line bg-surface text-fg-navy-800 shadow-sm',
              )}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>{formOpen ? tx('Hide filters', 'بستن فیلترها') : tx('Edit filters', 'ویرایش فیلترها')}</span>
            </button>
          )}
        </div>

        {/* Compact active filter summary when form is collapsed on mobile */}
        {!formOpen && activeSummary.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-line bg-surface-2/70 px-3 py-2 text-xs">
            <div className="min-w-0 flex-1 truncate text-fg-navy-700">
              <span className="font-semibold text-fg-navy-900">{tx('Active:', 'فیلتر فعال:')}</span>{' '}
              {activeSummary.join(' · ')}
            </div>
            <a href="#/horses/advanced" className="shrink-0 font-semibold text-fg-sky-700 hover:underline">
              {tx('Reset', 'پاک کردن')}
            </a>
          </div>
        )}

        <form
          className={cn('panel space-y-3 p-3.5 sm:p-4', !formOpen && 'max-sm:hidden')}
          onSubmit={(e) => {
            e.preventDefault();
            const next = new URLSearchParams();
            new FormData(e.currentTarget).forEach((v, k) => {
              if (String(v).trim()) next.set(k, String(v).trim());
            });
            if (window.innerWidth < 640) setFormOpen(false);
            const hash = '#/horses/advanced?' + next;
            if (location.hash === hash) retry((i) => i + 1);
            else location.hash = hash;
          }}
        >
          <p className="text-xs text-fg-navy-500">
            {tx(
              'Filters apply to the full public registry. Search terms appear in the page address.',
              'فیلترها بر همه سوابق عمومی اعمال می‌شوند؛ عبارت‌های جست‌وجو در نشانی صفحه قرار می‌گیرند.',
            )}
          </p>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
            {fields.map(([k, en, fa]) => {
              if (k === 'breed') {
                return (
                  <label key={k} className="min-w-0 text-xs font-semibold text-fg-navy-700">
                    {tx(en, fa)}
                    <select className={cn(inputCls, 'mt-1 font-normal')} name="breed" defaultValue={curBreed}>
                      <option value="">{tx('All breeds', 'همه نژادها')}</option>
                      {BREED_OPTIONS.map(([v, ben, bfa]) => {
                        const cnt = facets.loaded ? facets.breedCounts[v.toLowerCase()] : undefined;
                        return (
                          <option key={v} value={v}>
                            {lang === 'fa' ? bfa : ben}
                            {cnt !== undefined ? ` (${n(cnt)})` : ''}
                          </option>
                        );
                      })}
                      {curBreed && !BREED_OPTIONS.some(([v]) => v.toLowerCase() === curBreed.toLowerCase()) && (
                        <option value={curBreed}>{formatHorseBreed(curBreed, lang) || curBreed}</option>
                      )}
                    </select>
                  </label>
                );
              }
              if (k === 'sex') {
                return (
                  <label key={k} className="min-w-0 text-xs font-semibold text-fg-navy-700">
                    {tx(en, fa)}
                    <select className={cn(inputCls, 'mt-1 font-normal')} name="sex" defaultValue={curSex}>
                      <option value="">{tx('All sexes', 'همه جنس‌ها')}</option>
                      {SEX_OPTIONS.map(([v, sen, sfa]) => {
                        const cnt = facets.loaded ? facets.rawSexCounts[v.toLowerCase()] : undefined;
                        return (
                          <option key={v} value={v}>
                            {lang === 'fa' ? sfa : sen}
                            {cnt !== undefined ? ` (${n(cnt)})` : ''}
                          </option>
                        );
                      })}
                      {curSex && !SEX_OPTIONS.some(([v]) => v.toLowerCase() === curSex.toLowerCase()) && (
                        <option value={curSex}>{curSex}</option>
                      )}
                    </select>
                  </label>
                );
              }
              return (
                <label key={k} className="min-w-0 text-xs font-semibold text-fg-navy-700">
                  {tx(en, fa)}
                  <input
                    className={cn(inputCls, 'mt-1 font-normal')}
                    name={k}
                    maxLength={120}
                    dir="auto"
                    defaultValue={params.get(k) || ''}
                  />
                </label>
              );
            })}
            <label className="min-w-0 text-xs font-semibold text-fg-navy-700">
              {tx('Sort by', 'مرتب‌سازی')}
              <select className={cn(inputCls, 'mt-1 font-normal')} name="sort" defaultValue={sort}>
                <option value="name">{tx('Name', 'نام')}</option>
                <option value="year">{tx('Birth year', 'سال تولد')}</option>
                <option value="breed">{tx('Breed', 'نژاد')}</option>
                <option value="id">{tx('ID', 'شناسه')}</option>
              </select>
            </label>
            <label className="min-w-0 text-xs font-semibold text-fg-navy-700">
              {tx('Direction', 'ترتیب')}
              <select className={cn(inputCls, 'mt-1 font-normal')} name="dir" defaultValue={dir}>
                <option value="asc">{tx('Ascending', 'صعودی')}</option>
                <option value="desc">{tx('Descending', 'نزولی')}</option>
              </select>
            </label>
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-2 border-t border-line/70 pt-2.5">
            {flags.map(([k, en, fa]) => (
              <label key={k} className="inline-flex min-h-8 cursor-pointer items-center gap-2 text-xs font-medium text-fg-navy-700">
                <input type="checkbox" name={k} value="1" defaultChecked={params.get(k) === '1'} className="h-4 w-4 rounded accent-[#c76e32]" />
                {tx(en, fa)}
              </label>
            ))}
          </div>
          {/* Clean, space-efficient bottom action strip inside form */}
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 pt-1">
            <button className="btn-gold inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-bold text-white transition active:scale-[0.98]">
              <Search className="h-4 w-4" />
              <span>{tx('Search all records', 'جست‌وجوی سراسری')}</span>
            </button>
            <button
              type="reset"
              onClick={() => {
                location.hash = '/horses/advanced';
              }}
              className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-line bg-surface px-3.5 text-sm font-semibold text-fg-navy-700 transition hover:bg-surface-2 active:scale-95"
            >
              <RotateCcw className="h-4 w-4" />
              <span className="max-sm:sr-only">{tx('Reset', 'پاک کردن')}</span>
            </button>
          </div>
        </form>

        {invalid ? (
          <p role="alert" className="rounded-xl border border-rose-300 bg-rose-50 p-3 text-sm text-rose-800 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200">
            {tx(
              'Check the ID and Gregorian birth years (1500 onward, earliest first).',
              'شناسه و بازه سال‌های میلادی را بررسی کنید (از ۱۵۰۰، به ترتیب صعودی).',
            )}
          </p>
        ) : data === undefined ? (
          <div role="status" className="space-y-2.5">
            <div className="flex items-center gap-2 rounded-xl border border-line bg-surface px-3 py-2.5 text-sm text-fg-navy-600">
              <Search className="h-4 w-4 animate-pulse text-fg-sky-600" />
              <span>{tx('Searching the national registry…', 'در حال جست‌وجو در سامانه ملی…')}</span>
            </div>
            <div className="grid gap-2.5 lg:grid-cols-2">
              {[0, 1, 2, 3, 4, 5].map((k) => (
                <div key={k} className="rounded-2xl border border-line bg-surface p-3.5">
                  <div className="flex items-center gap-3">
                    <div className="h-9 w-9 shrink-0 animate-pulse rounded-full bg-surface-2" />
                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="h-4 w-44 max-w-full animate-pulse rounded bg-surface-2" />
                      <div className="h-3 w-56 max-w-full animate-pulse rounded bg-surface-2" />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : !data ? (
          <button
            className="inline-flex min-h-11 items-center justify-center rounded-xl border border-line bg-surface px-4 text-sm font-semibold"
            onClick={() => retry((i) => i + 1)}
          >
            {tx('Registry unavailable. Retry', 'سامانه در دسترس نیست. تلاش دوباره')}
          </button>
        ) : (
          <>
            <SearchPager
              offset={offset}
              count={data.rows.length}
              total={data.total}
              prevOffset={data.previousOffset}
              nextOffset={data.nextOffset}
              link={link}
              position="top"
            />

            {data.rows.length === 0 ? (
              <div className="panel p-8 text-center text-sm text-fg-navy-600">
                {tx('No public records match these filters.', 'هیچ سابقه عمومی با این فیلترها یافت نشد.')}
              </div>
            ) : (
              <ul className="grid gap-2.5 lg:grid-cols-2">
                {data.rows.map((r) => {
                  const primaryName =
                    (lang === 'fa' ? r.name_native : r.name_latin) || r.name_native || r.name_latin || '—';
                  const secondaryName = lang === 'fa' ? r.name_latin : r.name_native;
                  const showSecondary = Boolean(
                    secondaryName && secondaryName.trim() && secondaryName.trim().toLowerCase() !== primaryName.trim().toLowerCase(),
                  );
                  const sexKind = sexKindOf(r.sex_desc);
                  const sexLabel = formatHorseSex(r.sex_desc, r.birth_year, lang);
                  const breedLabel = formatHorseBreed(r.breed_desc, lang);
                  const breedColor = breedToneColor(r.breed_desc);
                  const coat = coatMeta(r.color_desc, lang);
                  const isDead = r.is_dead === 1;
                  const isInactive = !isDead && r.is_active === 0;
                  const strain = [r.main_strain_desc, r.sub_strain_desc].filter(Boolean).join(' · ');
                  const sireName = lang === 'fa' ? r.father_name_native || r.father_name : r.father_name || r.father_name_native;
                  const damName = lang === 'fa' ? r.mother_name_native || r.mother_name : r.mother_name || r.mother_name_native;
                  const ownerName = lang === 'fa' ? r.owner_name_native || r.owner_name : r.owner_name || r.owner_name_native;
                  const place = r.birth_place_desc?.trim() || '';

                  return (
                    <li key={r.id}>
                      <a
                        href={`#/horses/${r.id}`}
                        style={{ ['--ns-breed' as string]: breedColor }}
                        className="ns-card group block h-full rounded-2xl border border-line bg-surface p-3.5"
                      >
                        {/* Zone 1: Sex symbol + Name + Numeric IDs */}
                        <div className="flex items-start gap-2.5">
                          <span
                            title={r.sex_desc || undefined}
                            className={cn(
                              'mt-0.5 inline-grid h-9 w-9 shrink-0 place-items-center rounded-full text-base font-bold leading-none',
                              sexToneClasses(sexKind),
                            )}
                          >
                            {sexGlyph(sexKind)}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div
                                  dir="auto"
                                  className="truncate font-display text-[15px] font-bold leading-snug text-fg-navy-900 group-hover:text-fg-sky-800 sm:text-base"
                                >
                                  {primaryName}
                                </div>
                                {showSecondary && (
                                  <div dir="auto" className="truncate text-[11px] text-fg-navy-500">
                                    {secondaryName}
                                  </div>
                                )}
                              </div>
                              <div className="flex shrink-0 flex-col items-end gap-0.5 text-end">
                                <span
                                  dir="ltr"
                                  className="inline-flex items-center gap-0.5 font-mono text-[11px] font-semibold text-fg-navy-500 tabular-nums"
                                >
                                  #{r.id}
                                  <ArrowUpRight className="h-3 w-3 opacity-50 transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:opacity-100" />
                                </span>
                                {r.register_no && (
                                  <span dir="ltr" className="font-mono text-[11px] text-fg-navy-400 tabular-nums">
                                    {r.register_no}
                                  </span>
                                )}
                              </div>
                            </div>

                            {/* Zone 2: Core unboxed semantic metadata (zero pill soup) */}
                            <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-fg-navy-600">
                              {breedLabel && (
                                <span className="inline-flex items-center gap-1.5 font-semibold text-fg-navy-800">
                                  <span
                                    className="h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-black/10"
                                    style={{ background: breedColor }}
                                  />
                                  <span>{breedLabel}</span>
                                </span>
                              )}
                              {sexLabel && (
                                <>
                                  <span aria-hidden="true" className="text-fg-navy-300">·</span>
                                  <span
                                    title={r.sex_desc && r.sex_desc.toLowerCase() !== sexLabel.toLowerCase() ? r.sex_desc : undefined}
                                    className="font-medium"
                                    style={{
                                      color:
                                        sexKind === 'male'
                                          ? 'var(--enc-sex-male)'
                                          : sexKind === 'female'
                                            ? 'var(--enc-sex-female)'
                                            : sexKind === 'gelding'
                                              ? 'var(--enc-sex-gelding)'
                                              : undefined,
                                    }}
                                  >
                                    {sexLabel}
                                  </span>
                                </>
                              )}
                              {r.birth_year && (
                                <>
                                  <span aria-hidden="true" className="text-fg-navy-300">·</span>
                                  <span className="font-mono font-semibold text-fg-navy-700 tabular-nums" dir="ltr">
                                    {r.birth_year}
                                  </span>
                                </>
                              )}
                              {coat && (
                                <>
                                  <span aria-hidden="true" className="text-fg-navy-300">·</span>
                                  <span className="inline-flex items-center gap-1">
                                    <span
                                      className="inline-block h-2.5 w-2.5 shrink-0 rounded-[3px] ring-1 ring-black/20"
                                      style={{
                                        background: coat.swatchAlt
                                          ? `linear-gradient(135deg, ${coat.swatch} 50%, ${coat.swatchAlt} 50%)`
                                          : coat.swatch,
                                      }}
                                    />
                                    <span>{coat.label}</span>
                                  </span>
                                </>
                              )}
                              {strain && (
                                <>
                                  <span aria-hidden="true" className="text-fg-navy-300">·</span>
                                  <span dir="auto" className="truncate text-[11px] text-fg-navy-500">
                                    {strain}
                                  </span>
                                </>
                              )}
                              {isDead && (
                                <>
                                  <span aria-hidden="true" className="text-fg-navy-300">·</span>
                                  <span className="font-semibold" style={{ color: 'var(--enc-life-deceased)' }}>
                                    † {tx('Deceased', 'تلف‌شده')}
                                  </span>
                                </>
                              )}
                              {isInactive && (
                                <>
                                  <span aria-hidden="true" className="text-fg-navy-300">·</span>
                                  <span className="font-semibold" style={{ color: 'var(--enc-life-inactive)' }}>
                                    ○ {tx('Inactive', 'غیرفعال')}
                                  </span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Zone 3: Optional lineage & owner context (hairline divider, only when real data exists) */}
                        {(sireName || damName || ownerName || place) && (
                          <div className="mt-2.5 space-y-1.5 border-t border-line/70 pt-2 text-[11px]">
                            {(sireName || damName) && (
                              <div className="grid grid-cols-2 gap-2">
                                <div className="min-w-0 truncate">
                                  <span className="font-semibold" style={{ color: 'var(--enc-sex-male)' }}>
                                    {tx('Sire:', 'پدر:')}{' '}
                                  </span>
                                  <span dir="auto" className="text-fg-navy-700">
                                    {sireName || '—'}
                                  </span>
                                </div>
                                <div className="min-w-0 truncate">
                                  <span className="font-semibold" style={{ color: 'var(--enc-sex-female)' }}>
                                    {tx('Dam:', 'مادر:')}{' '}
                                  </span>
                                  <span dir="auto" className="text-fg-navy-700">
                                    {damName || '—'}
                                  </span>
                                </div>
                              </div>
                            )}
                            {(ownerName || place) && (
                              <div className="flex flex-wrap items-center gap-x-2 text-fg-navy-500">
                                {ownerName && (
                                  <span dir="auto" className="truncate">
                                    {tx('Owner:', 'مالک:')} <span className="text-fg-navy-700">{ownerName}</span>
                                  </span>
                                )}
                                {ownerName && place && <span aria-hidden="true">·</span>}
                                {place && (
                                  <span dir="auto" className="truncate">
                                    {place}
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        )}
                      </a>
                    </li>
                  );
                })}
              </ul>
            )}

            <SearchPager
              offset={offset}
              count={data.rows.length}
              total={data.total}
              prevOffset={data.previousOffset}
              nextOffset={data.nextOffset}
              link={link}
              position="bottom"
              onScrollTop={scrollTop}
            />
          </>
        )}
      </div>
    </div>
  );
}
