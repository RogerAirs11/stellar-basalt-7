import type { HorseCompetitionsResponse, HorsePersonLink, HorseRacingResponse } from '../../../contracts/platform';
import { registryRole, type RegistryRole } from '../../../frontend-kit/horsePeople';
import { checkedHorseHistory, fetchPublicProfileJson } from '../../../frontend-kit/publicHorseReads';
import {WINDOW_SIZE, registryWindow, normalizePublicQuery, validWindow} from './registryWindow';
import { parseRegistryDate } from '../../../registry/dates';
import { coatColorEncoding } from '../../../frontend-kit/registryEncoding';
import { localizeIranPlace } from '../../../frontend-kit/iranPlaceLabels';
import { formatHorseBreed, formatHorseSex } from './registryOptions';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { HORSES, setRegistryTotal, registerHorse, ALL_BY_ID, type Horse } from './data';
import type { L } from './i18n';

/**
 * LIVE DATA WIRING — the only seam between the exact donor app and the Horse DB platform.
 *
 * Design rules (owner directive): the donor app's components/pages/styles stay
 * byte-preserved; this module (plus tiny seams inside data.ts / Registry.tsx /
 * HorseDetail.tsx) replaces the mockup's demo registry with the real national
 * registry served by the same backend as the core frontend:
 *   - browse:   GET /api/horses?sort=completeness&dir=desc&limit=96&offset=0
 *   - search:   GET /api/search?q=…            (the platform's forgiving search)
 *   - profile:  GET /api/horses/:id
 * Fields the platform does not record (trust tiers, DNA, sales, height) stay
 * honestly empty — nothing is invented.
 */

export const PAGE_SIZE = WINDOW_SIZE;
export const firstWindow = registryWindow('completeness',1,'en',0,24)!;

// Zero is a neutral placeholder, never a sample horse portrait.
const l = (en: string | null | undefined, fa: string | null | undefined): L =>
  ({ en: (en && en.trim()) || (fa && fa.trim()) || '—', fa: (fa && fa.trim()) || (en && en.trim()) || '—' });

const COLOUR_MAP: Record<string, Horse['colour']> = {
  grey: 'grey', gray: 'grey', bay: 'bay', brown: 'bay', roan: 'bay', dun: 'bay', buckskin: 'bay',
  chestnut: 'chestnut', sorrel: 'chestnut', red: 'chestnut', black: 'black',
};
const colourOf = (desc: string | null | undefined): Horse['colour'] => {
  const key = (desc ?? '').trim().toLowerCase();
  return COLOUR_MAP[key] ?? 'bay';
};

const genderOf = (sex: string | null | undefined): Horse['gender'] => {
  const key = (sex ?? '').trim().toLowerCase();
  if (key === 'mare' || key === 'filly' || key === 'female' || key === 'مادیان') return 'mare';
  if (key === 'geld.' || key === 'gelding' || key === 'اخته' || key === 'اسب اخته') return 'gelding';
  return 'stallion';
};

const breedOf = (desc: string | null | undefined): L => l(formatHorseBreed(desc, 'en') || desc, formatHorseBreed(desc, 'fa') || desc);

export type RegistryRow = {
  id: number | string;
  register_no: string | null;
  microchip_no?: string | null;
  name_latin: string | null;
  name_native: string | null;
  father_id: number | string | null;
  father_name: string | null;
  father_name_native: string | null;
  mother_id: number | string | null;
  mother_name: string | null;
  mother_name_native: string | null;
  birth_year: number | null;
  birth_place_desc: string | null;
  breed_desc: string | null;
  sex_desc: string | null;
  color_desc: string | null;
  main_strain_desc?: string | null;
  sub_strain_desc?: string | null;
  is_active?: number;
  is_dead?: number | boolean;
  owner_name?: string | null;
  owner_name_native?: string | null;
  breeder_name?: string | null;
  breeder_name_native?: string | null;
  birth_date_typed?: string | { value?: unknown; calendar?: unknown; precision?: unknown } | null;
};

const birthOf = (row:RegistryRow) => {
  const typed=row.birth_date_typed, obj=typeof typed==='object'?typed:null;
  const value=String(obj?.value ?? (typeof typed==='string'?typed:row.birth_year) ?? '').trim();
  if (!value) return null;
  const precision=obj?.precision ?? ({4:'year',7:'month',10:'day'}[value.length]);
  try {const p=parseRegistryDate({value,precision,calendar:obj?.calendar ?? 'gregorian'},new Date().getFullYear());return p.ok?p.date:null;} catch {return null;}
};
export function mapRow(row: RegistryRow): Horse {
  const id = String(row.id);
  const birth=birthOf(row), raw=row.color_desc?.trim(), sex=row.sex_desc?.trim(), en=coatColorEncoding(raw,'en'), fa=coatColorEncoding(raw,'fa');
  const birthYearNum = typeof row.birth_year === 'number' ? row.birth_year : null;
  noteExtras(row);
  const strain = [row.main_strain_desc, row.sub_strain_desc].filter(Boolean).join(' · ');
  return {
    id,
    regId: row.register_no ?? '',
    name: l(row.name_latin, row.name_native),
    breed: breedOf(row.breed_desc),
    gender: genderOf(row.sex_desc),
    birth: birth?.value ?? '',
    registryFacts:{birth,recordedSex: /^(colt|filly|male|female|mare|stallion|geld\.|gelding|مادیان|نریان)$/i.test(sex??'')?genderOf(sex):undefined,deceased:row.is_dead==null?null:!!row.is_dead,coat:l(en?.label??raw,fa?.label??raw),swatch:en?.swatch??'transparent',sex:l(sex,formatHorseSex(sex,birthYearNum,'fa')||sex),breedingSex:/^(stallion|mare)$/i.test(sex??''),simpleCoat:/^(bay|black|grey|gray|chestnut|sorrel)$/i.test(raw??'')},
    colour: colourOf(row.color_desc),
    photo: 0,
    owner: l(row.owner_name, row.owner_name_native),
    breeder: l(row.breeder_name, row.breeder_name_native),
    location: l(localizeIranPlace(row.birth_place_desc, 'en'), localizeIranPlace(row.birth_place_desc, 'fa')),
    height: 0,
    discipline: 'endurance',
    sire: null,
    dam: null,
    sireId: row.father_id != null ? String(row.father_id) : undefined,
    damId: row.mother_id != null ? String(row.mother_id) : undefined,
    verified: { owner: false, passport: false, federation: false },
    dna: false,
    lastVet: '',
    blurb: strain ? l(strain, strain) : l('', ''),
  };
}

/** A minimal real-horse shell so pedigree links resolve to real names even
 * when the parent itself is outside the hydrated slice. Never listed.
 * Birth year and colour stay unknown (see Horse.shell) — nothing is invented. */
export function shellOf(id: string, name: L, birth: string, gender: Horse['gender']): Horse {
  return {
    id, regId: '', name, breed: l('Unknown', 'نامشخص'), gender, birth, colour: 'bay', shell: true, registryFacts:{birth:null,coat:l(null,null),sex:l(null,null),swatch:'transparent',breedingSex:false,simpleCoat:false},
    photo: 0, owner: l('—', '—'), breeder: l('—', '—'), location: l('—', '—'),
    height: 0, discipline: 'endurance', sire: null, dam: null,
    verified: { owner: false, passport: false, federation: false }, dna: false, lastVet: '',
    blurb: l('', ''),
  };
}

/* ---------------- hydration state ---------------- */

let hydrateStarted = false;
let hydrateDone = false;
const hydratedSubs = new Set<() => void>();
export const isHydrated = () => hydrateDone;

let browseState: 'loading' | 'ready' | 'failed' = 'loading';
const browseSubs = new Set<() => void>();
const subscribeBrowse = (fn: () => void) => { browseSubs.add(fn); return () => { browseSubs.delete(fn); }; };
export const useBrowseState = () => useSyncExternalStore(subscribeBrowse, () => browseState);
function setBrowseState(s: typeof browseState) { browseState = s; browseSubs.forEach(fn => fn()); }

function markHydrated() {
  if (hydrateDone) return;
  hydrateDone = true;
  hydratedSubs.forEach((x) => x());
}

/** Re-render trigger for pages already mounted while hydration finishes. */
export function useHydratedTick(): number {
  const [tick,setTick] = useState(hydrateDone ? 1 : 0);
  useEffect(() => { const fn = () => setTick(n => n+1); hydratedSubs.add(fn); if(hydrateDone)fn(); return () => { hydratedSubs.delete(fn); }; }, []);
  return tick;
}

function prepareRows(rows: RegistryRow[]) {
  const mapped = rows.map(mapRow);
  for (const h of mapped) registerHorse(h);

  // parent shells: real names for parents outside the slice (never listed)
  for (const row of rows) {
    for (const [pid, pname, pfa, pgender] of [
      [row.father_id, row.father_name, row.father_name_native, 'stallion'],
      [row.mother_id, row.mother_name, row.mother_name_native, 'mare'],
    ] as const) {
      if (pid == null || ALL_BY_ID.has(String(pid))) continue;
      ALL_BY_ID.set(String(pid), shellOf(String(pid), l(pname, pfa), '', pgender as Horse['gender']));
    }
  }
  return mapped;
}
function applyRows(rows:RegistryRow[],total:number|null){
  const mapped=prepareRows(rows);
  HORSES.splice(0,HORSES.length,...mapped);
  if(total!==null)setRegistryTotal(total);
}

// Only retain the current remote window. Superseded responses never update
// the shared lookup map, the current result set or the advertised total.
export function useRegistryWindow(url:string,offset:number){
  const [retry,setRetry]=useState(0);
  const [result,setResult]=useState<{url:string;rows:Horse[];total:number;failed:boolean}>();
  useEffect(()=>{
    setResult(undefined);
    if(!url)return;
    const controller=new AbortController();let active=true;
    const timeout=setTimeout(()=>controller.abort(),25000);
    async function read(){
      const delays=[900,2000,3500];
      try{
        let lastErr:unknown=null;
        for(let attempt=0;attempt<=delays.length;attempt++){
          if(!active||controller.signal.aborted)return;
          try{
            const response=await fetch(url,{credentials:'omit',cache:'no-store',signal:controller.signal,headers:{accept:'application/json'}});
            if(response.ok){
              const data=await response.json() as {rows:RegistryRow[];total:number;offset:number};
              if(!active)return;
              if(!validWindow(data,offset))throw Error('Invalid page');
              setResult({url,rows:prepareRows(data.rows),total:data.total,failed:false});
              return;
            }
            if(response.status>=400&&response.status<500&&response.status!==429)throw Error('Page unavailable');
            lastErr=Error('Page unavailable');
          }catch(err){
            if(!active||controller.signal.aborted)return;
            lastErr=err;
            if(err instanceof Error&&err.message==='Invalid page')throw err;
          }
          if(attempt<delays.length){
            await new Promise<void>(resolve=>{
              const t=setTimeout(resolve,delays[attempt]);
              controller.signal.addEventListener('abort',()=>{clearTimeout(t);resolve()},{once:true});
            });
          }
        }
        throw lastErr??Error('Page unavailable');
      }catch{if(active)setResult({url,rows:[],total:0,failed:true})}
      finally{clearTimeout(timeout)}
    }
    void read();
    return ()=>{active=false;clearTimeout(timeout);controller.abort()};
  },[url,offset,retry]);
  return {data:result?.url===url?result:undefined,retry:()=>setRetry(x=>x+1)};
}

/** One completeness-ranked preview on demand. Full search is server-backed. */
export async function hydrateRegistry(): Promise<void> {
  if (hydrateStarted) return;
  hydrateStarted = true;
  setBrowseState('loading');
  try {
    // Resilient fetch with backoff — handles slow VPN/mobile edges without saturating D1.
    const fetchFirst = async (): Promise<Response> => {
      const delays = [1200, 2500, 4000];
      let lastErr: unknown = null;
      for (let attempt = 0; attempt < 4; attempt++) {
        try {
          const res = await fetch(firstWindow.url, {credentials:'omit',cache:'no-store',signal: AbortSignal.timeout(25000), headers: { accept: 'application/json' } });
          if (res.ok || (res.status >= 400 && res.status < 500 && res.status !== 429)) return res;
          lastErr = new Error(`browse ${res.status}`);
        } catch (e) { lastErr = e; }
        if (attempt < 3) await new Promise((r) => setTimeout(r, delays[attempt]));
      }
      throw lastErr instanceof Error ? lastErr : new Error('browse failed');
    };
    const first = await fetchFirst();
    if (!first.ok) throw new Error(`browse ${first.status}`);
    const head = await first.json() as { rows: RegistryRow[]; total: number; offset:number };
    const total = typeof head.total === 'number' ? head.total : null;
    if (!validWindow(head,0)) throw new Error('Invalid registry response');
    // Render real records immediately on first page arrival.
    applyRows(head.rows,total); markHydrated(); setBrowseState('ready');
  } catch { if (!hydrateDone) { hydrateStarted = false; setBrowseState('failed'); } }
}

/* ---------------- platform meta ---------------- */

/** Live public registry-wide statistics from GET /api/platform/meta — the
 * same numbers the core frontend presents. Fetched once per session. */
export type PlatformMeta = { horses: number; people: number; ownerLinks: number; breederLinks: number; horsesWithBothParents: number; horsesWithDnaData: number };
let platformMeta: PlatformMeta | null = null;
const metaSubs = new Set<() => void>();
let metaStarted = false;
async function hydrateMeta(): Promise<void> {
  if (metaStarted) return;
  metaStarted = true;
  try {
    const res = await fetch('/api/platform/meta', { signal: AbortSignal.timeout(15000), headers: { accept: 'application/json' } });
    if (!res.ok) { metaStarted = false; return; }
    const body = await res.json() as { stats?: Record<string, number> };
    const s = body.stats;
    if (!s) { metaStarted = false; return; }
    platformMeta = {
      horses: s.horses ?? 0, people: s.people ?? 0, ownerLinks: s.ownerLinks ?? 0, breederLinks: s.breederLinks ?? 0,
      horsesWithBothParents: s.horsesWithBothParents ?? 0, horsesWithDnaData: s.horsesWithDnaData ?? 0,
    };
    if (platformMeta.horses > 0) setRegistryTotal(platformMeta.horses);
    metaSubs.forEach((fn) => fn());
  } catch { metaStarted = false; /* Leave the public count unavailable until next retry. */ }
}
export function usePlatformMeta(): PlatformMeta | null {
  const [v, setV] = useState<PlatformMeta | null>(platformMeta);
  useEffect(() => {
    hydrateMeta();
    const fn = () => setV(platformMeta);
    metaSubs.add(fn);
    return () => { metaSubs.delete(fn); };
  }, []);
  return v;
}

/* ---------------- live search ---------------- */

type SearchState = { term?:string; loading: boolean; failed?: boolean; rows: Horse[] | null };

/** Server-backed search for the Explorer. null = no active query (local
 * filtering only); rows = the platform's forgiving-search answers. */
export function useLiveSearch(q: string): SearchState {
  const trimmed = normalizePublicQuery(q);
  const [state, setState] = useState<SearchState>({ loading: false, rows: null });
  const seq = useRef(0);
  useEffect(() => {
    const id = ++seq.current;
    if (trimmed.length < 2) { setState({ term:trimmed, loading: false, rows: null }); return; }
    const controller = new AbortController();
    setState({ term:trimmed, loading: true, rows: null });
    const deadline=setTimeout(()=>{controller.abort();if(seq.current===id)setState({term:trimmed,loading:false,rows:null,failed:true})},15000);
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(trimmed)}`, { credentials:'omit', cache:'no-store', signal: controller.signal, headers: { accept: 'application/json' } });
        if (!res.ok) throw new Error(String(res.status));
        const body = await res.json() as { results: RegistryRow[] };
        if (controller.signal.aborted || seq.current !== id) return;
        if(!Array.isArray(body.results))throw Error('Invalid search response');
        const rows = body.results.map(mapRow);
        for (const h of rows) registerHorse(h); // pickers/stores resolve live ids via horseById
        setState({ term:trimmed, loading: false, rows });
      } catch {
        if (controller.signal.aborted || seq.current !== id) return;
        setState({ term:trimmed, loading: false, rows: null, failed: true });
      } finally {clearTimeout(deadline)}
    }, 300);
    return () => { controller.abort(); clearTimeout(timer);clearTimeout(deadline); };
  }, [trimmed]);
  return state.term===trimmed?state:{loading:trimmed.length>=2,rows:null};
}

/* ---------------- live ancestor tree ---------------- */

/** One node of the platform's ancestor tree (GET /api/horses/:id/pedigree —
 * the same endpoint the core frontend's pedigree intelligence uses). */
type AncestorNode = { horse: RegistryRow; relation: string; generation: number; parents?: AncestorNode[] };

const ancestorTreesFetched = new Map<string,number>();

/* module-level lineage version — bumped every time ancestor rows land, so
 * memoized pedigree builders can recompute even when the `horse` prop object
 * itself did not change identity. */
let lineageVersion = 0;
const lineageSubs = new Set<() => void>();

/** Subscribe to ancestor-tree arrivals. Tree-building components must include
 * this in their buildPedigree memo deps or newly registered ancestors will
 * never appear. */
export function useLineageVersion(): number {
  const [v, setV] = useState(lineageVersion);
  useEffect(() => {
    const fn = () => setV(lineageVersion);
    lineageSubs.add(fn);
    return () => { lineageSubs.delete(fn); };
  }, []);
  return v;
}

/** Fetch the real ancestor tree for a horse and register every ancestor so the
 * donor's pedigree builder resolves generation after generation — real ids,
 * real names, real parent links, exactly as the database holds them. Horses
 * already known in full are left untouched; name-only shells are upgraded.
 * Returns true when the tree actually landed; failures are NOT cached, so a
 * later attempt retries instead of poisoning the session with an empty tree. */
export async function fetchAncestorTree(id: string, depth = 5, onTick?: () => void, signal?: AbortSignal): Promise<boolean> {
  if ((ancestorTreesFetched.get(id)??0)>=depth) return true;
  try {
    const res = await fetch(`/api/horses/${encodeURIComponent(id)}/pedigree?depth=${depth}`, {credentials:'omit',cache:'no-store',signal:signal ? AbortSignal.any([signal, AbortSignal.timeout(18000)]) : AbortSignal.timeout(18000), headers: { accept: 'application/json' } });
    if (!res.ok) return false;
    const body = await res.json() as { tree?: AncestorNode };
    if (signal?.aborted || !body.tree || String(body.tree.horse?.id)!==id) return false;
    let added = 0;
    const walk = (n: AncestorNode) => {
      (n.parents ?? []).forEach(walk);
      const hid = n.horse && n.horse.id != null ? String(n.horse.id) : null;
      if (!hid || hid === id) return; // the root profile is owned by useLiveHorse
      const existing = ALL_BY_ID.get(hid);
      if (existing && existing.regId !== '') return;
      registerHorse(mapRow(n.horse));
      added++;
    };
    walk(body.tree);
    ancestorTreesFetched.set(id,Math.max(depth,ancestorTreesFetched.get(id)??0));
    if (added) {
      lineageVersion++;
      lineageSubs.forEach((f) => f());
      onTick?.();
    }
    return true;
  } catch { return false; /* the pedigree stays with whatever the hydrated slice knows */ }
}

/** Live lineage for the horse-detail views: pulls the platform's real ancestor
 * tree once per horse (cached for the session, failures retried) and
 * re-renders as it lands. */
export function useLineage(horse: Horse | string | undefined, depth = 5): number {
  const [tick, setTick] = useState(0);
  const id = typeof horse === 'string' ? horse : horse?.id;
  const numeric = /^[0-9]+$/.test(id ?? '');
  useEffect(() => {
    if (!id || !numeric) return;
    const controller = new AbortController();
    const { signal } = controller;
    let retry: ReturnType<typeof setTimeout> | undefined;
    async function load(attempt: number) {
      if (!id || signal.aborted) return;
      const ok = await fetchAncestorTree(id, depth, () => { if (!signal.aborted) setTick(t => t + 1); }, signal);
      if (!ok && !signal.aborted && attempt < 2) retry = setTimeout(() => void load(attempt + 1), 1500 * (attempt + 1));
    }
    void load(0);
    return () => { controller.abort(); clearTimeout(retry); };
  }, [id, numeric, depth]);
  return tick;
}

/* ---------------- live profile ---------------- */

export type LiveHorseStatus = { horse: Horse | undefined; loading: boolean; failed: boolean; roles?: { owner: RegistryRole; breeder: RegistryRole } };

/** Fetch a full profile for a horse outside the hydrated slice, with loading/error status. */
export function useLiveHorseState(id: string | null): LiveHorseStatus {
  const [state, setState] = useState<LiveHorseStatus>(() => ({ horse: undefined, loading: !!id, failed: false }));
  useEffect(() => {
    let active=true, request:AbortController|undefined, timeout:ReturnType<typeof setTimeout>|undefined;
    function clear(){request?.abort();clearTimeout(timeout)}
    async function load(silent = false){
      clear();if(!silent)setState({horse:undefined,loading:!!id,failed:false});
      if(!id||document.hidden)return;
      const controller=new AbortController();request=controller;
      timeout=setTimeout(()=>controller.abort(),18000);
      try{
        const res=await fetch(`/api/horses/${encodeURIComponent(id)}`,{headers:{accept:'application/json'},credentials:'omit',cache:'no-store',signal:controller.signal});
        const body=res.ok?await res.json() as {horse?:RegistryRow;people?:HorsePersonLink[];people_truncated?:boolean}:null;
        if(!active||request!==controller||document.hidden)return;
        if(!body?.horse||String(body.horse.id)!==id){if(!silent)setState({horse:undefined,loading:false,failed:res.status!==404});return}
        const mapped=mapRow(body.horse);registerHorse(mapped);
        const links = Array.isArray(body.people) ? body.people : [];
        const roles = {
          owner: registryRole(links, 'owner', body.horse.owner_name, body.horse.owner_name_native, body.people_truncated),
          breeder: registryRole(links, 'breeder', body.horse.breeder_name, body.horse.breeder_name_native, body.people_truncated),
        };
        setState({horse:mapped,roles,loading:false,failed:false});
      }catch{if(active&&request===controller&&!document.hidden&&!silent)setState({horse:undefined,loading:false,failed:true})}
      finally{if(controller===request)clearTimeout(timeout)}
    }
    const onVisible=()=>{if(!document.hidden)void load(true)};
    const restore=(e:PageTransitionEvent)=>{if(e.persisted)void load(true)};
    void load(false);document.addEventListener('visibilitychange',onVisible);window.addEventListener('pageshow',restore);
    return ()=>{active=false;clear();document.removeEventListener('visibilitychange',onVisible);window.removeEventListener('pageshow',restore)};
  },[id]);
  return state.horse&&state.horse.id!==id?{horse:undefined,loading:!!id,failed:false}:state;
}

/** Fetch a full profile for a horse outside the hydrated slice. */
export function useLiveHorse(id: string | null): Horse | undefined {
  return useLiveHorseState(id).horse;
}

/* =====================================================================
   R161 DATA PARITY — the remaining read endpoints the core (heritage)
   frontend serves, wired into the donor app through this same seam:
   people directory + person profiles, horse competitions + racing,
   descendants (offspring), pedigree intelligence (COI/completeness),
   registry-wide analytics, newsroom content, marketplace listings and
   the platform's breeding pairing analysis. All read-only, anonymous,
   failure-safe (the demo surfaces remain as fallback, nothing invented).
   ===================================================================== */

async function getJSON<T>(url: string): Promise<T | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(15000), headers: { accept: 'application/json' } });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch { return null; }
}

export type LiveHorseExtra = { deceased:boolean };
const liveExtras=new Map<string,LiveHorseExtra>();
export const liveExtraOf=(id:string)=>liveExtras.get(id)??null;
function noteExtras(row:RegistryRow){
 if(row.id!=null && row.is_dead!=null)liveExtras.set(String(row.id),{deceased:row.is_dead===1||row.is_dead===true});
}

/* ---------------- people directory (live) ---------------- */

export type LivePerson = {
  id: number;
  name: L;
  ownerCount: number;
  breederCount: number;
  importerCount: number;
  passportCount: number;
  roles: string[];
  dataOrigin: string | null;
  entityType: string | null;
};

export type LivePersonProfile = {
  person: LivePerson;
  horses: Array<{ horse: Horse; role: string }>;
  truncated: boolean;
};

function mapPerson(p: { id: number; name_latin?: string | null; name_native?: string | null; owner_count?: number; breeder_count?: number; importer_count?: number; passport_receiver_count?: number; roles?: string[]; data_origin?: string | null; entity_type?: string | null }): LivePerson {
  return {
    id: p.id,
    name: l(p.name_latin, p.name_native),
    ownerCount: p.owner_count ?? 0,
    breederCount: p.breeder_count ?? 0,
    importerCount: p.importer_count ?? 0,
    passportCount: p.passport_receiver_count ?? 0,
    roles: Array.isArray(p.roles) ? p.roles : [],
    dataOrigin: p.data_origin ?? null,
    entityType: p.entity_type ?? null,
  };
}

/** Search/paginate the platform people registry (GET /api/people). */
export async function fetchPeople(q: string, limit = 60, offset = 0, roleOrBreedersOnly: boolean | string = false): Promise<{ people: LivePerson[]; nextOffset: number | null } | null> {
  const params = new URLSearchParams({ limit: String(limit), offset: String(offset) });
  const roleParam = typeof roleOrBreedersOnly === "string" ? roleOrBreedersOnly.trim() : (roleOrBreedersOnly ? "breeder" : "");
  if (roleParam) params.set("role", roleParam);
  if (q.trim()) params.set('q', q.trim());
  const body = await getJSON<{ people?: Parameters<typeof mapPerson>[0][]; nextOffset?: number | null }>(`/api/people?${params.toString()}`);
  if (!body || !Array.isArray(body.people)) return null;
  return { people: body.people.map(mapPerson), nextOffset: body.nextOffset === undefined ? (body.people.length >= limit ? offset + body.people.length : null) : body.nextOffset };
}

/** One person's profile with the horses they are linked to (GET /api/people/:id). */
export async function fetchPersonProfile(id: number): Promise<LivePersonProfile | null> {
  const body = await getJSON<{ person?: Parameters<typeof mapPerson>[0]; horses?: Array<RegistryRow & { role?: string }>; truncated?: boolean }>(`/api/people/${id}`);
  if (!body || !body.person) return null;
  const horses = (body.horses ?? []).map((row) => ({ horse: mapRow(row), role: row.role ?? '' }));
  for (const h of horses) registerHorse(h.horse);
  return { person: mapPerson(body.person), horses, truncated: body.truncated ?? false };
}

/* ---------------- horse competitions + racing (live) ---------------- */

export async function fetchHorseCompetitions(id: number, signal: AbortSignal): Promise<HorseCompetitionsResponse> {
  const data = await fetchPublicProfileJson<HorseCompetitionsResponse>(`/api/horses/${id}/competitions?history_limit=50`, signal);
  return checkedHorseHistory(id, data);
}

export async function fetchHorseRacing(id: number, signal: AbortSignal): Promise<HorseRacingResponse> {
  const data = await fetchPublicProfileJson<HorseRacingResponse>(`/api/horses/${id}/racing`, signal);
  return checkedHorseHistory(id, data);
}

/* ---------------- descendants / offspring (live) ---------------- */

export type LiveOffspringRecord = { kids: Horse[]; truncated: boolean };
export async function fetchDescendants(id: number, signal: AbortSignal): Promise<LiveOffspringRecord> {
  const { tree, truncated } = await fetchPublicProfileJson<{tree?: { horse?: RegistryRow; children?: Array<{ horse?: RegistryRow }> }; truncated?: boolean }>(
    `/api/horses/${id}/descendants?depth=1&max=160`, signal,
  );
  if (Number(tree?.horse?.id) !== id || signal.aborted) throw new Error('Invalid or mismatched descendant tree');
  const kids: Horse[] = [];
  for (const child of tree?.children ?? []) {
    if (!child.horse || child.horse.id == null) continue;
    const mapped = mapRow(child.horse);
    registerHorse(mapped);
    kids.push(mapped);
  }
  return { kids, truncated: truncated ?? false };
}

/* ---------------- pedigree intelligence (live COI) ---------------- */

export type LiveCoefficients = {
  inbreedingPercent: number | null;
  completenessPercent: number;
  analyzedHorses: number;
  zeroWithinIncomplete: boolean;
  status: string;
};

export async function fetchCoefficients(id: string, depth = 4): Promise<LiveCoefficients | null> {
  const body = await getJSON<{
    horseId:number;depth:number;inbreedingPercent?: number | null; pedigreeCompletenessPercent?: number; analyzedHorses?: number;
    zeroWithinIncompleteAncestry?: boolean; status?: string;
  }>(`/api/horses/${encodeURIComponent(id)}/pedigree/coefficients?depth=${depth}`);
  if (!body || String(body.horseId)!==id || body.depth!==depth || !Number.isFinite(body.pedigreeCompletenessPercent)) return null;
  return {
    inbreedingPercent: body.inbreedingPercent ?? null,
    completenessPercent: body.pedigreeCompletenessPercent ?? 0,
    analyzedHorses: body.analyzedHorses ?? 0,
    zeroWithinIncomplete: body.zeroWithinIncompleteAncestry ?? false,
    status: body.status ?? 'ok',
  };
}

/* ---------------- registry-wide analytics (live) ---------------- */

export type LiveAnalytics = {
  horseCount: number;
  algorithmVersion: string;
  birthDecades: Array<{ decade: number; count: number }>;
  sexDistribution: Array<{ label: string; count: number }>;
  topBreeds: Array<{ label: string; count: number }>;
  topBirthPlaces: Array<{ label: string; count: number }>;
  parentage: { bothParentsPercent: number; oneParentPercent: number; noParentsPercent: number } | null;
  activity: { active?: { count: number; percent: number }; deceased?: { count: number; percent: number }; imported?: { count: number; percent: number }; stallions?: { count: number; percent: number } } | null;
};

let liveAnalytics: LiveAnalytics | null = null;
const analyticsSubs = new Set<() => void>();
let analyticsStarted = false;

/** GET /api/analytics/registry — the same analytical workspace the core
 * frontend's /stats pages render, fetched once per session. */
export function useRegistryAnalytics(): LiveAnalytics | null {
  const [v, setV] = useState<LiveAnalytics | null>(liveAnalytics);
  useEffect(() => {
    if (!analyticsStarted) {
      analyticsStarted = true;
      (async () => {
        let body: Record<string, unknown> | null = null;
        try {
          const res = await fetch('/api/analytics/registry', { signal: AbortSignal.timeout(15000), headers: { accept: 'application/json' } });
          if (res.status === 409) return;
          if (!res.ok) { analyticsStarted = false; return; }
          body = await res.json() as Record<string, unknown>;
        } catch {
          analyticsStarted = false;
          return;
        }
        if (!body || typeof body.horseCount !== 'number') return;
        const parentage = body.parentage as { bothParentsPercent?: number; oneParentPercent?: number; noParentsPercent?: number } | undefined;
        liveAnalytics = {
          horseCount: body.horseCount,
          algorithmVersion: String(body.algorithmVersion ?? ''),
          birthDecades: (body.birthDecades as Array<{ decade: number; count: number }>) ?? [],
          sexDistribution: (body.sexDistribution as Array<{ label: string; count: number }>) ?? [],
          topBreeds: (body.topBreeds as Array<{ label: string; count: number }>) ?? [],
          topBirthPlaces: (body.topBirthPlaces as Array<{ label: string; count: number }>) ?? [],
          parentage: parentage ? { bothParentsPercent: parentage.bothParentsPercent ?? 0, oneParentPercent: parentage.oneParentPercent ?? 0, noParentsPercent: parentage.noParentsPercent ?? 0 } : null,
          activity: (body.activity as LiveAnalytics['activity']) ?? null,
        };
        analyticsSubs.forEach((fn) => fn());
      })();
    }
    const fn = () => setV(liveAnalytics);
    analyticsSubs.add(fn);
    return () => { analyticsSubs.delete(fn); };
  }, []);
  return v;
}

/* ---------------- newsroom content (live) ---------------- */

export type LivePost = {
  id: string;
  kind: string;
  title: L;
  summary: L;
  body: L;
  tags: string[];
  sources: Array<{ title: string; url: string }>;
  cover: string | null;
  coverCredit: string | null;
  publishedAt: string | null;
  author: string | null;
};

export type LiveComment = {
  id: string;
  post_id: string;
  author_name: string;
  body: string;
  locale: string;
  likes: number;
  created_at: string;
};

export async function fetchContentPosts(limit = 40, offset = 0): Promise<{ posts: LivePost[]; total: number } | null> {
  const body = await getJSON<{
    posts?: Array<{
      id?: string; slug?: string; kind?: string;
      title_en?: string; title_fa?: string; summary_en?: string; summary_fa?: string; body_en?: string; body_fa?: string;
      tags?: string[]; sources?: Array<{ title?: string; url?: string }>;
      cover_image_url?: string | null; cover_image_credit?: string | null; published_at?: string | null; author_label?: string | null;
    }>;
    total?: number;
  }>(`/api/content/posts?limit=${limit}&offset=${offset}`);
  if (!body || !Array.isArray(body.posts)) return null;
  return {
    posts: body.posts.map((p) => ({
      id: p.id ?? p.slug ?? '',
      kind: p.kind ?? 'article',
      title: l(p.title_en, p.title_fa),
      summary: l(p.summary_en, p.summary_fa),
      body: l(p.body_en, p.body_fa),
      tags: p.tags ?? [],
      sources: (p.sources ?? []).filter((s): s is { title: string; url: string } => Boolean(s?.url)).map((s) => ({ title: s.title || s.url, url: s.url })),
      cover: p.cover_image_url ?? null,
      coverCredit: p.cover_image_credit ?? null,
      publishedAt: p.published_at ?? null,
      author: p.author_label ?? null,
    })),
    total: body.total ?? body.posts.length,
  };
}

export async function fetchContentComments(postId: string): Promise<LiveComment[]> {
  const body = await getJSON<{ comments?: LiveComment[] }>(`/api/content/posts/${encodeURIComponent(postId)}/comments?limit=100`);
  return Array.isArray(body?.comments) ? body.comments : [];
}

export async function submitContentComment(postId: string, input: { author_name: string; body: string; locale: 'fa' | 'en' }): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(`/api/content/posts/${encodeURIComponent(postId)}/comments`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      credentials: 'include',
      body: JSON.stringify(input),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => null) as { message?: string; error?: { message?: string } } | null;
      return { ok: false, error: err?.error?.message || err?.message || `HTTP ${res.status}` };
    }
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

/* ---------------- marketplace listings (live) ---------------- */

export type LiveListing = {
  id: string;
  horseId: number | null;
  title: string | null;
  horseName: L;
  breed: L;
  sex: string | null;
  birthYear: number | null;
  priceToman: number | null;
  priceVisible: boolean;
  negotiable: boolean;
  city: string | null;
  starts: number | null;
  status: string;
  listedAt: string;
};

export async function fetchMarketListings(limit = 24, offset = 0): Promise<{ listings: LiveListing[]; total: number } | null> {
  const body = await getJSON<{
    rows?: Array<{
      id?: string; horse_id?: number | null; title?: string | null; name_latin?: string | null; name_native?: string | null;
      breed_desc?: string | null; sex_desc?: string | null; birth_year?: number | null;
      asking_price_toman?: number | null; price_visible?: number; negotiable?: number; seller_city?: string | null;
      competition_starts?: number | null; status?: string; listed_at?: string;
    }>;
    total?: number;
  }>(`/api/market/listings?limit=${limit}&offset=${offset}`);
  if (!body || !Array.isArray(body.rows)) return null;
  return {
    listings: body.rows.map((r) => ({
      id: r.id ?? '',
      horseId: r.horse_id ?? null,
      title: r.title ?? null,
      horseName: l(r.name_latin, r.name_native),
      breed: l(r.breed_desc, r.breed_desc),
      sex: r.sex_desc ?? null,
      birthYear: r.birth_year ?? null,
      priceToman: r.asking_price_toman ?? null,
      priceVisible: r.price_visible !== 0,
      negotiable: r.negotiable === 1,
      city: r.seller_city ?? null,
      starts: r.competition_starts ?? null,
      status: r.status ?? 'active',
      listedAt: r.listed_at ?? '',
    })),
    total: body.total ?? body.rows.length,
  };
}

/* ---------------- breeding pairing analysis (live) ---------------- */

export type LivePairing = {
  projectedCoiPercent: number | null;
  relationshipPercent: number | null;
  kinshipPercent: number | null;
  sireCoiPercent: number | null;
  damCoiPercent: number | null;
  sireCompleteness: number|null;
  damCompleteness: number|null;
  commonAncestors: Array<{ id: number; name: L; fromDepth:number;toDepth:number }>;
  classification: string | null;
  classificationLabel: string | null;
  closeMatingWarning: boolean;
  closeMatingWarningText: string | null;
  foalAvkPercent: number | null;
};

export async function fetchPairingAnalysis(sireId:string,damId:string,depth=7):Promise<LivePairing|null>{
  if(!/^[1-9]\d*$/.test(sireId)||!/^[1-9]\d*$/.test(damId)||sireId===damId)return null;
  const body=await getJSON<import('../../../contracts/platform').BreedingPairingAnalysisResponse>(`/api/breeding/pairing-analysis?sire=${sireId}&dam=${damId}&depth=${depth}`);
  if(!body||String(body.sireId)!==sireId||String(body.damId)!==damId||body.depth!==depth||body.status!=='ok'||body.integrity?.cycleDetected||body.integrity?.truncated)return null;
  return {
    projectedCoiPercent: body.projectedOffspringInbreedingPercent ?? null,
    relationshipPercent: body.parentalRelationshipPercent ?? null,
    kinshipPercent: body.parentalKinshipPercent ?? null,
    sireCoiPercent: body.sireInbreedingPercent ?? null,
    damCoiPercent: body.damInbreedingPercent ?? null,
    sireCompleteness: body.sirePedigreeCompletenessPercent ?? null,
    damCompleteness: body.damPedigreeCompletenessPercent ?? null,
    commonAncestors: (body.commonAncestors ?? []).filter(c=>c.horse?.id>0 && Number.isInteger(c.fromDepth) && Number.isInteger(c.toDepth)).map((c) => ({
      id: c.horse?.id ?? 0,
      name: l(c.horse?.name_latin, c.horse?.name_native),
      fromDepth:c.fromDepth, toDepth:c.toDepth,
    })),
    classification: body.verdict?.classification ?? null,
    classificationLabel: body.verdict?.classificationLabel ?? null,
    closeMatingWarning: body.verdict?.closeMatingWarning ?? false,
    closeMatingWarningText: body.verdict?.closeMatingWarningText ?? null,
    foalAvkPercent: body.ancestorLoss?.projectedFoalAvkPercent ?? null,
  };
}

/* ---------------- generic on-mount fetch hook ---------------- */

/** Fetch-once-per-key state helper: (null, false) = loading/not applicable,
 * (data, false) = ready, (null, true) = genuinely empty or failed. */
export function useLiveFetch<T>(key: string | null, fetcher: (k: string) => Promise<T | null>): { data: T | null; done: boolean } {
  const [state,setState]=useState<{key:string|null;data:T|null;done:boolean}>({key:null,data:null,done:false});
  useEffect(()=>{
    let active=true;
    setState({key,data:null,done:false});
    if(key)void fetcher(key).then(data=>{if(active)setState({key,data,done:true})}).catch(()=>{if(active)setState({key,data:null,done:true})});
    return ()=>{active=false};
  },[key]);
  return state.key===key?state:{data:null,done:false};
}

/* ---------------- professional directory (live) ---------------- */

export type LiveDirectoryPerson = {
  personId: number;
  name: L;
  categories: string[];
  province: string | null;
  provinceNeedsReview: boolean;
  city: string | null;
  languages: string | null;
  availability: string | null;
  contactNote: string;
};

export type LiveDirectoryCredential = {
  role: string;
  issuerName: string;
  identifier: string;
  issuedAt: string | null;
  expiresAt: string | null;
  isActive: boolean;
  verificationLevel: string;
  verificationState: string;
};

function mapDirectoryPerson(p: {
  person_id?: number; name_latin?: string | null; name_native?: string | null; service_categories?: string[];
  province_code?: string | null; province_needs_review?: boolean; city?: string | null;
  languages?: string | null; availability_text?: string | null; contact_note?: string;
}): LiveDirectoryPerson {
  return {
    personId: p.person_id ?? 0,
    name: l(p.name_latin, p.name_native),
    categories: p.service_categories ?? [],
    province: p.province_code ?? null,
    provinceNeedsReview: p.province_needs_review ?? false,
    city: p.city ?? null,
    languages: p.languages ?? null,
    availability: p.availability_text ?? null,
    contactNote: p.contact_note ?? '',
  };
}

export async function fetchDirectoryPersons(opts: { category?: string; name?: string; cursor?: number } = {}): Promise<{ persons: LiveDirectoryPerson[]; nextCursor: number | null } | null> {
  const params = new URLSearchParams();
  if (opts.category) params.set('category', opts.category);
  if (opts.name?.trim()) params.set('name', opts.name.trim());
  if (opts.cursor != null) params.set('cursor', String(opts.cursor));
  const body = await getJSON<{ persons?: Parameters<typeof mapDirectoryPerson>[0][]; next_cursor?: number | null }>(`/api/directory/persons?${params.toString()}`);
  if (!body || !Array.isArray(body.persons)) return null;
  return { persons: body.persons.map(mapDirectoryPerson), nextCursor: body.next_cursor ?? null };
}

export async function fetchDirectoryPerson(id: number): Promise<{ person: LiveDirectoryPerson; credentials: LiveDirectoryCredential[] } | null> {
  const body = await getJSON<{
    person?: Parameters<typeof mapDirectoryPerson>[0];
    credentials?: Array<{ role?: string; issuer_name?: string; identifier?: string; issued_at?: string | null; expires_at?: string | null; is_active?: boolean; verification_level?: string; verification_state?: string }>;
  }>(`/api/directory/persons/${id}`);
  if (!body || !body.person) return null;
  return {
    person: mapDirectoryPerson(body.person),
    credentials: (body.credentials ?? []).map((c) => ({
      role: c.role ?? '',
      issuerName: c.issuer_name ?? '',
      identifier: c.identifier ?? '',
      issuedAt: c.issued_at ?? null,
      expiresAt: c.expires_at ?? null,
      isActive: c.is_active ?? false,
      verificationLevel: c.verification_level ?? '',
      verificationState: c.verification_state ?? '',
    })),
  };
}

/* ---------------- sport: federation races + competition calendar (live) ---------------- */

export type LiveRaceRow = {
  raceId: string;
  name: string | null;
  date: string | null;
  location: string | null;
  distanceM: number | null;
  ageClass: string | null;
  breed: string | null;
  status: string | null;
  starters: number | null;
  prizes: string | null;
};

export type LiveCompetitionRow = {
  id: number;
  name: L;
  date: string;
  venue: string;
  discipline: string;
  tier: string;
  season: number;
  resultCount: number | null;
};

export async function fetchRacingRaces(limit = 12, offset = 0): Promise<{ races: LiveRaceRow[]; total: number; source: string } | null> {
  const body = await getJSON<{
    races?: Array<{ race_id?: string; race_name?: string | null; week_date?: string | null; location?: string | null; distance_m?: number | null; age_class?: string | null; breed?: string | null; status?: string | null; starters_count?: number; prizes?: string | null }>;
    total?: number;
    provenance?: { source?: string };
  }>(`/api/racing/races?limit=${limit}&offset=${offset}`);
  if (!body || !Array.isArray(body.races)) return null;
  return {
    races: body.races.map((r) => ({
      raceId: r.race_id ?? '',
      name: r.race_name ?? null,
      date: r.week_date ?? null,
      location: r.location ?? null,
      distanceM: r.distance_m ?? null,
      ageClass: r.age_class ?? null,
      breed: r.breed ?? null,
      status: r.status ?? null,
      starters: r.starters_count ?? null,
      prizes: r.prizes ?? null,
    })),
    total: body.total ?? body.races.length,
    source: body.provenance?.source ?? 'asbdavani',
  };
}

export async function fetchCompetitions(limit = 12, offset = 0): Promise<{ rows: LiveCompetitionRow[]; total: number } | null> {
  const body = await getJSON<{
    rows?: Array<{ id?: number; name_native?: string; name_latin?: string | null; event_date?: string; venue?: string; discipline?: string; tier?: string; season?: number; result_count?: number }>;
    total?: number;
  }>(`/api/competitions?limit=${limit}&offset=${offset}`);
  if (!body || !Array.isArray(body.rows)) return null;
  return {
    rows: body.rows.map((r) => ({
      id: r.id ?? 0,
      name: l(r.name_latin ?? r.name_native, r.name_native),
      date: r.event_date ?? '',
      venue: r.venue ?? '',
      discipline: r.discipline ?? '',
      tier: r.tier ?? '',
      season: r.season ?? 0,
      resultCount: r.result_count ?? null,
    })),
    total: body.total ?? body.rows.length,
  };
}
