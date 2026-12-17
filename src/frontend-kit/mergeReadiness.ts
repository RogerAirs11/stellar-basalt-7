import type {MergePreviewResponse} from '../contracts/platform';

/** UI guard only. The server rechecks permission and rebuilds the manifest. */
export function canCommitPreview(preview:MergePreviewResponse|null,kept:number|null,merged:number|null):boolean {
  return !!preview && kept!==null && merged!==null && kept!==merged &&
    preview.dry_run===true && preview.operator?.authorized===true && preview.command_permission==='horse.edit' &&
    preview.kept?.id===kept && preview.merged?.id===merged &&
    preview.bounds?.within_bounds===true && preview.blockers?.length===0 &&
    typeof preview.manifest_digest==='string' && preview.manifest_digest.trim().length>0;
}
