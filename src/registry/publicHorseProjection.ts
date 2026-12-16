import { PUBLIC_HORSE_COLUMNS_H, PUBLIC_HORSE_FIELDS } from '../db/types';
import { json } from '../api/http';
import { checkedReadRows, nonnegativeInteger, readUnavailable } from '../db/readResults';
import { normalizePublicHorseRecord } from '../db/publicProjection';
import type { RegistryQueryPlan } from './query';

const roles = ['owner','breeder','importer','passport_receiver'] as const;

/** Resolve current public registry links at read time. The legacy analytics
 * name materialization has no independent audience/revision certificate on
 * every provider. Resolve one current person ID per role (rather than two
 * independently correlated name queries) and use that row for both names.
 * Callers must page IDs first, and separately enforce horse visibility. */
export function registryHorseProjectionSql(fromSql: string, whereSql = '', projection: 'full'|'preview' = 'full'): string {
  const selectedRoles = projection === 'preview' ? roles.slice(0,2) : roles;
  const columns = projection === 'preview' ? PUBLIC_HORSE_FIELDS.filter(f=>f!=='microchip_no').map(f=>`h.${f}`).join(',') : PUBLIC_HORSE_COLUMNS_H;
  const names = selectedRoles.flatMap(role => [`p_${role}.name_latin AS ${role}_name`, `p_${role}.name_native AS ${role}_name_native`]);
  const joins = selectedRoles.map(role => `LEFT JOIN people p_${role} ON p_${role}.id=(
    SELECT p.id FROM horse_people hp JOIN people p ON p.id=hp.person_id
    WHERE hp.horse_id=h.id AND hp.role='${role}' AND hp.is_current=1 AND p.deleted_at IS NULL
    ORDER BY p.name_latin COLLATE NOCASE,p.id LIMIT 1)`);
  return `SELECT ${columns.replace('h.father_id', 'f.id AS father_id').replace('h.mother_id', 'm.id AS mother_id')},
    f.name_latin AS father_name, f.name_native AS father_name_native,
    m.name_latin AS mother_name, m.name_native AS mother_name_native, ${names.join(', ')}
    ${fromSql}
    LEFT JOIN horses f ON f.id=h.father_id AND f.deleted_at IS NULL AND f.is_active=1
    LEFT JOIN horses m ON m.id=h.mother_id AND m.deleted_at IS NULL AND m.is_active=1
    ${joins.join('\n    ')}${whereSql ? ` WHERE ${whereSql}` : ''}`;
}

export function registryBrowseResponse(result: unknown, total: number, plan: RegistryQueryPlan): Response {
  const rows = checkedReadRows(result, plan.limit, 'registry_browse_unavailable');
  const ids = new Set<number>();
  for (const row of rows) {
    const id = nonnegativeInteger(row.id);
    if (!id || ids.has(id)) readUnavailable('registry_browse_unavailable');
    ids.add(id);
  }
  // If the optional counter disagrees with this page, do not advertise false
  // totals. Reconcile its maintained state offline; never trigger a scan retry.
  if (rows.length !== Math.min(plan.limit, Math.max(0,total-plan.offset))) readUnavailable('registry_browse_unavailable');
  return json({
    rows: rows.map(row => normalizePublicHorseRecord({ ...row, id: nonnegativeInteger(row.id)! })),
    total, limit: plan.limit, offset: plan.offset,
    nextOffset: plan.offset + plan.limit < total ? plan.offset + plan.limit : null,
    previousOffset: plan.offset > 0 ? Math.max(0, plan.offset - plan.limit) : null,
    sort: plan.requestedSort, dir: plan.direction, filter: plan.filter,
  });
}

export function registryHorseDeepPageSelectSql(plan: RegistryQueryPlan): string {
  return `WITH page_ids AS MATERIALIZED (
      SELECT h.id FROM horses h${plan.countJoinsSql}
      WHERE ${plan.where}
      ORDER BY ${plan.sortSql} ${plan.directionSql}, h.id ASC
      LIMIT ? OFFSET ?
    )
    ${registryHorseProjectionSql("FROM page_ids page CROSS JOIN horses h ON h.id=page.id")}
    ORDER BY ${plan.sortSql} ${plan.directionSql}, h.id ASC`;
}
