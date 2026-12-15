import type {D1Database} from '@cloudflare/workers-types';
import type {QualitySummaryResponse} from '../contracts/platform';
import {HttpError} from '../api/http';
import {checkedReadRows} from './readResults';

// Compatibility path until the independently fenced publisher is qualified.
// Only the first CTE visits issue rows and checks subject visibility. Materialize
// counts, not private messages/identifiers. One statement => one visibility
// snapshot, including on adapters whose batch reads have weaker isolation.
export const PUBLIC_QUALITY_SQL = `WITH grouped AS MATERIALIZED (
  SELECT q.severity,q.issue_code,COUNT(*) AS n
  FROM data_quality_issues q
  WHERE q.resolved_at IS NULL AND (q.horse_id IS NULL OR EXISTS (
    SELECT 1 FROM horses h WHERE h.id=q.horse_id AND h.deleted_at IS NULL AND h.is_active=1
  ))
  GROUP BY q.severity,q.issue_code
), ranked AS (
  SELECT issue_code AS value,SUM(n) AS amount FROM grouped GROUP BY issue_code
  ORDER BY amount DESC,issue_code ASC LIMIT 12
)
SELECT 'severity' AS category,severity AS value,SUM(n) AS amount FROM grouped GROUP BY severity
UNION ALL SELECT 'code' AS category,value,amount FROM ranked
ORDER BY category DESC,amount DESC,value ASC`;

function refused():never {
  throw new HttpError(503,'quality_summary_unavailable','Public quality statistics are temporarily unavailable.');
}

export async function readPublicQuality(db:D1Database):Promise<QualitySummaryResponse> {
  const result = await db.prepare(PUBLIC_QUALITY_SQL).all<{category:string;value:string;amount:number|string}>();
  const rows=checkedReadRows(result,15,'quality_summary_unavailable');
  const severities: QualitySummaryResponse['severities']=[];
  const topIssueCodes: QualitySummaryResponse['topIssueCodes']=[];
  let openIssues=0, rankedTotal=0;
  for (const row of rows) {
    if (typeof row.value!=='string' || !row.value ||
        (typeof row.amount!=='number' && !(typeof row.amount==='string' && /^\d+$/.test(row.amount)))) refused();
    const count=Number(row.amount);
    if (!Number.isSafeInteger(count) || count<=0) refused();
    if(row.category==='severity' && ['warning','info','error'].includes(row.value)) {
      if(severities.some(item=>item.value===row.value)) refused();
      severities.push({value:row.value,count});openIssues+=count;
    } else if(row.category==='code') {
      if(topIssueCodes.some(item=>item.value===row.value)) refused();
      topIssueCodes.push({value:row.value,count});rankedTotal+=count;
    } else refused();
  }
  if(!Number.isSafeInteger(openIssues) || rankedTotal>openIssues || topIssueCodes.length>12 ||
     (topIssueCodes.length<12 && rankedTotal!==openIssues)) refused();
  return {openIssues,severities,topIssueCodes,summarySource:'live-public-sql'};
}
