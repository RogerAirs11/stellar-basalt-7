import { json } from '../http';
import { readPublicMeta } from '../../db/publicMeta';

/** Stats-only path for public clients. No runtime/auth probes, live aggregate
 * fallback, source import filenames or internal quality counts. */
export async function publicRegistryStats(env: Env): Promise<Response> {
  const unavailable = () => json({error:{code:'registry_stats_unavailable',message:'Public statistics are temporarily unavailable.'}},
    {status:503,headers:{'retry-after':'120','cache-control':'private, no-store'}});
  if (env.DB_RUNTIME?.failoverUsed || (env.DB_RUNTIME && env.DB_RUNTIME.active !== 'd1')) return unavailable();
  const snapshot = await readPublicMeta(env.DB).catch(() => null);
  if (!snapshot) return unavailable();
  const {horses,people,ownerLinks,breederLinks,horsesWithBothParents,horsesWithDnaData} = snapshot.stats;
  if (horsesWithBothParents>horses || horsesWithDnaData>horses) return unavailable();
  return json({kind:'registry-stats-v1', revision:snapshot.revision, generatedAt:snapshot.generatedAt,
    stats:{horses,people,ownerLinks,breederLinks,horsesWithBothParents,horsesWithDnaData}});
}
