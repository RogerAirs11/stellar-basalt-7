// Public presentation model only. Never infer parentage or copy private
// evidence, even if an unexpected upstream response includes more fields.
export type EvidenceKind = 'attestations' | 'genetics';
export type EvidenceLine = { title:string; category:string; ref:string; issued:string; expires:string; status:string; result:string };
function text(value:unknown) { return typeof value==='string' ? value.trim() : ''; }
function object(value:unknown):Record<string,unknown> {
  if (!value || typeof value!=='object' || Array.isArray(value)) throw Error('Invalid evidence');
  return value as Record<string,unknown>;
}
export function publicEvidenceModel(raw:unknown, id:string, kind:EvidenceKind, fa:boolean) {
  const data=object(raw);
  const genetics=kind==='genetics';
  const subject=genetics?object(data.horse).id:data.horse_id;
  const rows=genetics?data.tests:data.attestations;
  if(String(subject)!==id || !Array.isArray(rows))throw Error('Mismatched evidence');
  const items:EvidenceLine[] = rows.slice(0,200).map(value=>{
    const row=object(value);
    if(genetics){
      if((row.horse_id!=null && String(row.horse_id)!==id)||row.public_disclosed!==1 || row.verified!==1 || !text(row.test_type) || row.interpretation_scope!=='recorded_genotype_only')throw Error('Unexpected disclosure');
      return {title:text(row.test_type),category:text(row.test_category),result:text(row.result),issued:text(row.tested_at),ref:'',expires:'',status:''};
    }
    if(String(row.horse_id)!==id || row.scope_redacted!==true || !text(row.id) || !text(row.effective_status))throw Error('Invalid attestation');
    const issuer=object(row.issuer);
    const status=row.status!=='active' ? text(row.status)||'unknown'
      : issuer.status==='suspended' ? 'issuer_suspended'
      : issuer.status==='retired' ? 'issuer_retired'
      : issuer.status!=='active' ? 'issuer_inactive' : text(row.effective_status);
    return {title:(fa && text(issuer.name_native))||text(issuer.name)||'—',category:text(row.record_kind),ref:text(row.id),issued:text(row.issued_at),expires:text(row.expires_at),status,result:''};
  });
  return {items,more:data.truncated===true || rows.length>200};
}
