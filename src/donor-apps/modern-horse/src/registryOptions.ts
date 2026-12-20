import { useEffect, useState } from 'react';
import { breedEncoding, coatColorEncoding, horseSexSymbol, registrySexKind, type BreedTone } from '../../../frontend-kit/registryEncoding';
import type { HorseSexKind } from '../../../frontend-kit/horseDisplay';

/** Canonical breed values returned by GET /api/registry/facets and accepted by GET /api/horses?breed=...
 *  Placeholder import markers ("convert Fanava", "UNKNOWN") are intentionally excluded from filter menus
 *  and formatted honestly as "Unspecified / نامشخص" when rendered on records. */
export type CanonicalOption = readonly [value: string, en: string, fa: string];

export const BREED_OPTIONS: readonly CanonicalOption[] = [
  ['Arabian', 'Arabian', 'عرب'],
  ['Part Bred', 'Part Bred', 'پارت‌برد (دوخون)'],
  ['Thoroughbred', 'Thoroughbred', 'تروبرد'],
  ['Turkoman', 'Turkoman', 'ترکمن'],
  ['Sport Horses', 'Sport Horses', 'اسب ورزشی'],
  ['Kurdish', 'Kurdish', 'کرد'],
  ['Persian Plateau', 'Persian Plateau', 'فلات ایران'],
  ['Caspian', 'Caspian', 'خزری'],
  ['Darehshouri', 'Darehshouri', 'دره‌شوری'],
  ['legally Imported', 'Legally Imported', 'وارداتی قانونی'],
  ['Friesian', 'Friesian', 'فریزین'],
  ['Pony', 'Pony', 'پونی'],
  ['YEK_SAR', 'Yek Sar', 'یک‌سر'],
] as const;

/** Exact raw sex values present in the public database.
 *  Note: legacy Fanava imports recorded ~98% of all females as "Filly" and ~99% of all males as "Colt"
 *  regardless of age. Display helpers normalize adults honestly without rewriting raw DB values. */
export const SEX_OPTIONS: readonly CanonicalOption[] = [
  ['Filly', 'Filly (legacy female)', 'مادیان (ثبت‌شده: Filly)'],
  ['Mare', 'Mare', 'مادیان (Mare)'],
  ['مادیان', 'Mare (Persian label)', 'مادیان (فارسی)'],
  ['Colt', 'Colt (legacy male)', 'نریان (ثبت‌شده: Colt)'],
  ['Stallion', 'Stallion', 'نریان (Stallion)'],
  ['نریان', 'Stallion (Persian label)', 'نریان (فارسی)'],
  ['Geld.', 'Gelding', 'اخته (Gelding)'],
] as const;

const JUNK_VALS = new Set(['convert fanava', 'convertfromexcell', 'unknown', 'null', 'n/a', 'na', '-']);
const BREED_FA = Object.fromEntries(BREED_OPTIONS.map(([v, , fa]) => [v.toLowerCase(), fa]));
const BREED_EN = Object.fromEntries(BREED_OPTIONS.map(([v, en]) => [v.toLowerCase(), en]));

export const BREED_TONE_HEX: Readonly<Record<BreedTone, string>> = {
  arabian: '#c9a227',
  partbred: '#8270bd',
  thoroughbred: '#3f9d6b',
  turkoman: '#2f9f8e',
  sport: '#4f8fd8',
  kurdish: '#65956d',
  plateau: '#b76748',
  caspian: '#38a3b8',
  darehshouri: '#c05c7f',
  friesian: '#5b5f6b',
  imported: '#6b838a',
  convert: '#8a8578',
  other: '#7c8b90',
};

export function breedToneColor(raw: string | null | undefined): string {
  const enc = breedEncoding(raw, 'en');
  if (enc) return BREED_TONE_HEX[enc.tone] ?? BREED_TONE_HEX.other;
  return BREED_TONE_HEX.other;
}

export function formatHorseBreed(raw: string | null | undefined, lang: string): string {
  const t = (raw ?? '').trim();
  if (!t) return '';
  const k = t.toLowerCase();
  if (JUNK_VALS.has(k)) return lang === 'fa' ? 'نامشخص' : 'Unspecified';
  return (lang === 'fa' ? BREED_FA[k] : BREED_EN[k]) || breedEncoding(t, lang === 'fa' ? 'fa' : 'en')?.label || t;
}

export function isYoungFoalYear(birthYear: number | null | undefined): boolean {
  if (typeof birthYear !== 'number' || !Number.isFinite(birthYear) || birthYear < 1900) return false;
  const age = new Date().getFullYear() - birthYear;
  return age >= 0 && age <= 4;
}

/** Age-aware display label for sex_desc.
 *  Prevents labeling 40–50 year old Fanava horses imported as "Filly"/"Colt" as young foals. */
export function formatHorseSex(raw: string | null | undefined, birthYear: number | null | undefined, lang: string): string {
  const t = (raw ?? '').trim();
  if (!t) return '';
  const k = t.toLowerCase();
  if (JUNK_VALS.has(k)) return lang === 'fa' ? 'نامشخص' : 'Unspecified';
  const young = isYoungFoalYear(birthYear);
  if (k === 'filly') return lang === 'fa' ? (young ? 'کره ماده' : 'مادیان') : (young ? 'Filly' : 'Mare');
  if (k === 'colt') return lang === 'fa' ? (young ? 'کره نر' : 'نریان') : (young ? 'Colt' : 'Stallion');
  if (k === 'mare' || k === 'female' || k === 'مادیان') return lang === 'fa' ? 'مادیان' : 'Mare';
  if (k === 'stallion' || k === 'male' || k === 'نریان') return lang === 'fa' ? 'نریان' : 'Stallion';
  if (k === 'geld.' || k === 'gelding' || k === 'geld' || k === 'اخته' || k === 'اسب اخته') return lang === 'fa' ? 'اخته' : 'Gelding';
  return t;
}

export function sexKindOf(raw: string | null | undefined): HorseSexKind {
  return registrySexKind(raw);
}

/** Stable cross-platform sex glyphs matching Core registryEncoding.ts (uses ◇ for gelding, never ⚲). */
export function sexGlyph(kind: HorseSexKind | 'stallion' | 'mare' | 'gelding' | undefined): string {
  if (kind === 'stallion') return '♂';
  if (kind === 'mare') return '♀';
  if (kind === 'gelding') return '◇';
  if (kind === 'male' || kind === 'female' || kind === 'unknown') return horseSexSymbol(kind);
  return '·';
}

export function coatMeta(raw: string | null | undefined, lang: string) {
  const t = (raw ?? '').trim();
  if (!t || JUNK_VALS.has(t.toLowerCase())) return null;
  const enc = coatColorEncoding(t, lang === 'fa' ? 'fa' : 'en');
  if (enc) return enc;
  return { className: 'coat-unknown', swatch: '#b8bec2', label: t };
}

/* ---------- Lightweight cached national facet counts (1 fetch per session) ---------- */
export type FacetEntry = { value: string; count: number };
export type RegistryFacetSummary = {
  breedCounts: Record<string, number>;
  rawSexCounts: Record<string, number>;
  sexCounts: { stallion: number; mare: number; gelding: number };
  loaded: boolean;
};

const EMPTY_FACETS: RegistryFacetSummary = {
  breedCounts: {},
  rawSexCounts: {},
  sexCounts: { stallion: 0, mare: 0, gelding: 0 },
  loaded: false,
};

let cachedFacets: RegistryFacetSummary | null = null;
let inflightFacets: Promise<RegistryFacetSummary> | null = null;

function buildFacetSummary(payload: { breeds?: FacetEntry[]; sexes?: FacetEntry[] }): RegistryFacetSummary {
  const breedCounts: Record<string, number> = {};
  for (const item of payload.breeds ?? []) {
    if (typeof item?.value === 'string' && typeof item?.count === 'number') {
      breedCounts[item.value.trim().toLowerCase()] = item.count;
    }
  }
  const rawSexCounts: Record<string, number> = {};
  const sexCounts = { stallion: 0, mare: 0, gelding: 0 };
  for (const item of payload.sexes ?? []) {
    if (typeof item?.value === 'string' && typeof item?.count === 'number') {
      const k = item.value.trim().toLowerCase();
      rawSexCounts[k] = item.count;
      const kind = registrySexKind(item.value);
      if (kind === 'male') sexCounts.stallion += item.count;
      else if (kind === 'female') sexCounts.mare += item.count;
      else if (kind === 'gelding') sexCounts.gelding += item.count;
    }
  }
  return { breedCounts, rawSexCounts, sexCounts, loaded: true };
}

export function useRegistryFacets(): RegistryFacetSummary {
  const [facets, setFacets] = useState<RegistryFacetSummary>(() => cachedFacets ?? EMPTY_FACETS);
  useEffect(() => {
    if (cachedFacets) { setFacets(cachedFacets); return; }
    let active = true;
    if (!inflightFacets) {
      inflightFacets = fetch('/api/registry/facets', { credentials: 'omit', headers: { accept: 'application/json' } })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (!data || typeof data !== 'object') return EMPTY_FACETS;
          const summary = buildFacetSummary(data as { breeds?: FacetEntry[]; sexes?: FacetEntry[] });
          cachedFacets = summary;
          return summary;
        })
        .catch(() => EMPTY_FACETS)
        .finally(() => { inflightFacets = null; });
    }
    void inflightFacets.then((summary) => { if (active) setFacets(summary); });
    return () => { active = false; };
  }, []);
  return facets;
}
