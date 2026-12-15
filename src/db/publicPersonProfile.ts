import type { D1Database } from '@cloudflare/workers-types';
import { checkedReadRows, nonnegativeInteger, readUnavailable } from './readResults';
import { normalizePublicHorseRecord } from './publicProjection';

const limit = 100;
const countFields = ['owner_count','breeder_count','importer_count','passport_receiver_count','horse_count'] as const;
const textFields = ['name_latin','name_native','breed_desc','sex_desc','color_desc','register_no','birth_place_desc','main_strain_desc','sub_strain_desc'] as const;
const numberFields = ['birth_year','father_id','mother_id','is_active','is_dead'] as const;
const unavailable = () => readUnavailable('person_profile_unavailable');
const text = (v: unknown): string | null => v === null || typeof v === 'string' ? v : unavailable();
const count = (v: unknown): number => nonnegativeInteger(v) ?? unavailable();

// Scope the link scan to one currently visible registry person. Preserve the
// historical role-count semantics (including non-current links), but exclude
// inactive/archived horses. Counts, identities and the 101-row lookahead share
// one statement snapshot; never trust legacy analytics for this projection.
export const PUBLIC_PERSON_PROFILE_SQL = `WITH subject AS MATERIALIZED (
  SELECT id,name_latin,name_native FROM people WHERE id=? AND deleted_at IS NULL
), links AS MATERIALIZED (
  SELECT hp.horse_id,hp.role,hp.is_current FROM subject p
  CROSS JOIN horse_people hp CROSS JOIN horses h
  WHERE hp.person_id=p.id AND h.id=hp.horse_id AND h.deleted_at IS NULL AND h.is_active=1
), totals AS (
  SELECT COUNT(CASE WHEN role='owner' THEN 1 END) AS owner_count,
    COUNT(CASE WHEN role='breeder' THEN 1 END) AS breeder_count,
    COUNT(CASE WHEN role='importer' THEN 1 END) AS importer_count,
    COUNT(CASE WHEN role='passport_receiver' THEN 1 END) AS passport_receiver_count,
    COUNT(DISTINCT horse_id) AS horse_count FROM links
), page_ids AS MATERIALIZED (
  SELECT l.horse_id,l.role,l.is_current,h.birth_year,h.name_latin
  FROM links l JOIN horses h ON h.id=l.horse_id
  ORDER BY l.is_current DESC,h.birth_year DESC NULLS LAST,h.name_latin COLLATE NOCASE NULLS FIRST,h.id,l.role
  LIMIT 101
), page AS (
  SELECT i.role,i.is_current,h.id,h.name_latin,h.name_native,h.birth_year,h.breed_desc,h.sex_desc,h.color_desc,
    (SELECT id FROM horses parent WHERE parent.id=h.father_id AND parent.deleted_at IS NULL AND parent.is_active=1) AS father_id,
    (SELECT id FROM horses parent WHERE parent.id=h.mother_id AND parent.deleted_at IS NULL AND parent.is_active=1) AS mother_id,
    h.register_no,h.birth_place_desc,h.is_active,h.is_dead,h.main_strain_desc,h.sub_strain_desc
  FROM page_ids i JOIN horses h ON h.id=i.horse_id
) SELECT p.id AS person_id,p.name_latin AS person_name_latin,p.name_native AS person_name_native,
  totals.*,page.* FROM subject p CROSS JOIN totals LEFT JOIN page ON 1=1
  ORDER BY page.is_current DESC,page.birth_year DESC NULLS LAST,page.name_latin COLLATE NOCASE NULLS FIRST,page.id,page.role`;

export async function readPublicPersonProfile(db: D1Database, id: number) {
  const result = await db.prepare(PUBLIC_PERSON_PROFILE_SQL).bind(id).all();
  const rows = checkedReadRows(result, limit+1, 'person_profile_unavailable');
  if (!rows.length) return null;
  const first = rows[0];
  if (count(first.person_id) !== id || id < 1) unavailable();
  const person = { id, name_latin:text(first.person_name_latin), name_native:text(first.person_name_native),
    owner_count:count(first.owner_count),breeder_count:count(first.breeder_count),
    importer_count:count(first.importer_count),passport_receiver_count:count(first.passport_receiver_count),horse_count:count(first.horse_count) };
  const roleCount = person.owner_count+person.breeder_count+person.importer_count+person.passport_receiver_count;
  if (!Number.isSafeInteger(roleCount) || person.horse_count>roleCount || countFields.slice(0,4).some(k=>person[k]>person.horse_count)) unavailable();
  const horses: Record<string,unknown>[] = [];
  const seen = new Set<string>();
  const horseIds = new Set<number>();
  const pageRoleCounts = new Map<string,number>();
  for (const row of rows) {
    if (count(row.person_id)!==id || row.person_name_latin!==person.name_latin || row.person_name_native!==person.name_native || countFields.some(k=>count(row[k])!==person[k])) unavailable();
    if (row.id===null) {
      if (rows.length!==1 || roleCount!==0 || person.horse_count!==0 || row.role!==null || row.is_current!==null || [...textFields,...numberFields].some(k=>row[k]!==null)) unavailable();
      continue;
    }
    const horseId=count(row.id), role=row.role;
    if (!horseId || typeof role!=='string' || !['owner','breeder','importer','passport_receiver'].includes(role) || count(row.is_active)!==1 || ![0,1].includes(count(row.is_current)) || ![0,1].includes(count(row.is_dead))) unavailable();
    const key=`${horseId}:${role}`;
    if (seen.has(key)) unavailable();
    seen.add(key);horseIds.add(horseId);pageRoleCounts.set(role as string,(pageRoleCounts.get(role as string)??0)+1);
    const horse:Record<string,unknown>={id:horseId,role};
    for (const field of textFields) horse[field]=text(row[field]);
    for (const field of numberFields) horse[field]=row[field]===null ? null : count(row[field]);
    // Only public fields are returned, never internal or adapter-added columns.
    horses.push(normalizePublicHorseRecord(horse));
  }
  if (horses.length!==Math.min(roleCount,limit+1) || horseIds.size>person.horse_count || (roleCount<=limit+1 && horseIds.size!==person.horse_count) || countFields.slice(0,4).some(k=>(pageRoleCounts.get(k.slice(0,-6))??0)>person[k])) unavailable();
  return {person,horses:horses.slice(0,limit),truncated:horses.length>limit};
}
