import {it,expect} from 'vitest';
import {publicEvidenceModel as project} from '../../src/donor-apps/modern-horse/src/publicEvidenceModel';
const testRow={test_type:'Example',test_category:'parentage',verified:1,public_disclosed:1,interpretation_scope:'recorded_genotype_only',notes:'hidden',lab_accession:'hidden'};
const issuer={name:'Registry',name_native:'سامانه',status:'active'};
const att={horse_id:15,id:'ref',status:'active',effective_status:'expired',scope_redacted:true,issuer,statement:'hidden'};
const show=(row:unknown)=>project({horse_id:15,attestations:[row]},'15','attestations',true).items[0];
it('shows only public fields and preserves limited scope and expiry',()=>{
 const out=show(att);
 expect(out).toMatchObject({title:'سامانه',ref:'ref',status:'expired'});
 expect(JSON.stringify(out)).not.toContain('hidden');
 expect(show({...att,issuer:{...issuer,status:'suspended'}}).status).toBe('issuer_suspended');
 expect(show({...att,status:'revoked',issuer:{...issuer,status:'retired'}}).status).toBe('revoked');
 expect(()=>show({...att,scope_redacted:false})).toThrow();
 expect(()=>show({...att,horse_id:16})).toThrow();
});
it('checks public consent, horse identity, verification and genotype scope',()=>{
 const read=(row:unknown)=>project({horse:{id:15},tests:[row]},'15','genetics',false);
 expect(JSON.stringify(read(testRow))).not.toContain('hidden');
 for(const change of [{verified:0},{public_disclosed:0},{interpretation_scope:'clinical'},{horse_id:16}]){
   expect(()=>read({...testRow,...change})).toThrow();
 }
 expect(()=>project({horse:{id:16},tests:[]},'15','genetics',false)).toThrow();
});
