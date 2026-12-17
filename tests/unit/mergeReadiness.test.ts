import {it,expect} from 'vitest';
import {canCommitPreview} from '../../src/frontend-kit/mergeReadiness';
import type {MergePreviewResponse} from '../../src/contracts/platform';
const sample={dry_run:true,operator:{authorized:true},command_permission:'horse.edit',kept:{id:1},merged:{id:2},bounds:{within_bounds:true},blockers:[],manifest_digest:'digest'} as unknown as MergePreviewResponse;
it('binds the approval to both identities in order',()=>{
 expect(canCommitPreview(sample,1,2)).toBe(true);
 for(const [a,b] of [[2,1],[1,3],[3,2],[1,1]])expect(canCommitPreview(sample,a,b)).toBe(false);
});
it('does not offer a commit on incomplete or blocked previews',()=>{
 for(const change of [{operator:{authorized:false}},{command_permission:'horse.read'},{bounds:{within_bounds:false}},{blockers:[{}]},{manifest_digest:null},{manifest_digest:' '},{kept:null},{dry_run:false}]){
  expect(canCommitPreview({...sample,...change} as MergePreviewResponse,1,2)).toBe(false);
 }
});
