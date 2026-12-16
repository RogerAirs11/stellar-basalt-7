import { describe, expect, it, vi } from 'vitest';
import { openRealDatabase } from '../helpers/realDatabase';
import { routeApi } from '../../src/api/routes';

async function fixture(summaryTotal = 2) {
  const db = await openRealDatabase();
  await db.exec(`INSERT INTO horses(id,name_latin,is_active) VALUES (18901,'Public',1),(18902,'Private',0);
    INSERT INTO data_quality_issues(horse_id,issue_code,severity,message) VALUES
    (18901,'PUBLIC_ISSUE','warning','public'),(18902,'PRIVATE_ISSUE','error','private');`);
  const payload = { runtimeSummary: {
    stats: { horses: summaryTotal, searchRows: summaryTotal, people: 999, ownerLinks: 999, breederLinks: 999, importerLinks: 999,
      passportReceiverLinks: 999, horsesWithBothParents: 999, horsesWithDnaData: 999, openQualityIssues: 999 },
    quality: { openIssues: 999, severities: [], topIssueCodes: [{ value: 'PRIVATE_STALE_LABEL', count: 999 }] }, source: null,
  } };
  await db.prepare(`INSERT INTO analytics_snapshots(key,schema_version,algorithm_version,source_revision,source_horse_count,generated_at,payload_json)
    VALUES('registry-runtime','2.1.0','2.1.0','same-old-revision',?,CURRENT_TIMESTAMP,?)`)
    .bind(summaryTotal, JSON.stringify(payload)).run();
  await db.exec("UPDATE registry_state SET analytics_stale=0,analytics_source_revision='same-old-revision'");
  return db;
}

async function get(db: Awaited<ReturnType<typeof fixture>>, path: string) {
  const r = await routeApi(new Request('https://registry.test'+path), { DB: db, APP_ENV: 'production' } as Env);
  expect(r.status).toBe(200);expect(r.headers.get('cache-control')).toContain('no-store');
  return await r.json() as Record<string, any>;
}

describe('public quality and metadata do not trust legacy global freshness', () => {
  it.each([1, 2])('uses exact public quality even when the old cohort total is %i', async total => {
    const db = await fixture(total), body = await get(db, '/api/quality/summary');
    expect(body).toMatchObject({ openIssues: 1, summarySource: 'live-public-sql' });
    expect(body.snapshotStale).not.toBe(false);
    expect(JSON.stringify(body)).not.toMatch(/PRIVATE_|999/);
  });
  it('observes quality-only changes with unchanged horse totals and legacy stamps', async () => {
    const db = await fixture(1);
    expect((await get(db, '/api/quality/summary')).openIssues).toBe(1);
    await db.exec("INSERT INTO data_quality_issues(horse_id,issue_code,severity,message) VALUES(18901,'NEW_PUBLIC','warning','new')");
    expect((await get(db, '/api/quality/summary')).openIssues).toBe(2);
  });
  it('withdrawals immediately remove issue categories and counts', async () => {
    const db = await fixture();await db.exec('UPDATE horses SET is_active=0 WHERE id=18901');
    const body = await get(db, '/api/quality/summary');expect(body.openIssues).toBe(0);expect(body.topIssueCodes).toEqual([]);
  });
  it('cold metadata without optional tables folds horse totals into the existing attribute scan', async () => {
    const db = await fixture(1);
    const prepare = vi.spyOn(db,'prepare');
    const body = await get(db,'/api/platform/meta');
    expect(body.stats.horses).toBe(1);
    const queries = prepare.mock.calls.map(([sql])=>sql);
    expect(queries.filter(sql=>sql.includes('AS active_total'))).toHaveLength(1);
    expect(queries.filter(sql=>sql.includes('FROM horse_search_source s JOIN horses'))).toHaveLength(1);
    expect(queries.filter(sql=>/SELECT COUNT\(\*\) AS count FROM horses WHERE deleted_at/i.test(sql))).toHaveLength(0);
    await db.exec('UPDATE horses SET is_active=0 WHERE id=18901');
    const after=await get(db,'/api/platform/meta');
    expect(after.stats.horses).toBe(0);
    expect(after.health.horses).toBe(0);
  });
  it('metadata does not leak legacy summary aggregates even when counts match', async () => {
    const db = await fixture(1), body = await get(db, '/api/platform/meta');
    expect(body.stats.horses).toBe(1);expect(body.stats.openQualityIssues).toBe(1);
    expect(body.stats.ownerLinks).toBe(0);expect(body.statsSource).toBe('live-public-sql');
    expect(body.snapshotStale).toBe(true);expect(body.health.analyticsReady).toBe(false);
    expect(JSON.stringify(body.stats)).not.toContain('999');
  });
});
