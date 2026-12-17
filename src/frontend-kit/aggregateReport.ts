import type { RegistryAnalyticsResponse } from '../contracts/platform';

// Never spread source objects into the download. Even small complements can
// reveal the suppressed count when the registry total is known.
export const reportFields=['registration','birthYear','breed','sex','bothParents','anyParent','nativeName'] as const;
export function aggregateReport(data:RegistryAnalyticsResponse){
 const total=data.horseCount;
 if(!Number.isSafeInteger(total)||total<20||typeof data.generatedAt!=='string'||!Number.isFinite(Date.parse(data.generatedAt)))return null;
 const coverage=reportFields.flatMap(field=>{
  const matches=data.dataCoverage?.fields?.filter(item=>item.key===field)??[];
  if(matches.length!==1)return [];
  const count=matches[0].count;
  if(!Number.isSafeInteger(count)||count<10||total-count<10)return [];
  return [{field,count,percent:Math.round(1000*count/total)/10}];
 });
 return {schema:'registry-coverage-v1',snapshotUTC:new Date(data.generatedAt).toISOString(),total,coverage,
  scope:'Registry records only; not a census. Missing, ambiguous or small groups and small complements are omitted.'};
}
