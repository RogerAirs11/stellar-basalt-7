import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { databaseAtlasResponse, DATABASE_ATLAS_PATH as root } from '../../src/research/atlas';
import { atlasHtml, atlasCss, atlasClient } from '../../src/research/atlas-assets';
import snapshot from '../../src/research/schema-snapshot.json';

const response = (suffix = '', method = 'GET') => databaseAtlasResponse(new Request('https://registry.example' + root + suffix, { method }));
describe('unlisted, row-free database atlas', () => {
  it('serves only static resources without accepting a database binding', async () => {
    for (const [suffix, type] of [['', 'text/html'], ['/atlas.css', 'text/css'], ['/atlas.js', 'text/javascript'], ['/schema.json', 'application/json']]) {
      const result = response(suffix)!;
      expect(result.status).toBe(200);
      expect(result.headers.get('content-type')).toContain(type);
      expect(result.headers.get('x-robots-tag')).toContain('noindex');
      expect(result.headers.get('referrer-policy')).toBe('no-referrer');
      expect(result.headers.get('cache-control')).toBe('private, no-cache');
      expect((await result.text()).length).toBeGreaterThan(100);
      expect(await response(suffix, 'HEAD')!.text()).toBe('');
    }
    expect(databaseAtlasResponse(new Request('https://registry.example/research/other'))).toBeNull();
    expect(databaseAtlasResponse(new Request('https://registry.example/research/database-atlas-impostor'))).toBeNull();
    expect(response('/unknown')!.status).toBe(404);
    expect(response('/toString')!.status).toBe(404);
    expect(response('/__proto__')!.status).toBe(404);
    expect(await response('/unknown', 'HEAD')!.text()).toBe('');
    expect(response('', 'POST')!.status).toBe(405);
    expect(response('', 'DELETE')!.headers.get('allow')).toBe('GET, HEAD');
  });
  it('uses same-origin external assets compatible with production CSP; hidden is not private', async () => {
    expect(atlasHtml).toBe(readFileSync('src/research/atlas.html', 'utf8'));
    expect(atlasCss).toBe(readFileSync('src/research/atlas.css', 'utf8'));
    expect(atlasClient).toBe(readFileSync('src/research/atlas-client.js', 'utf8'));
    const html = await response()!.text();
    expect(html).toContain('فهرست‌نشده');
    expect(html).toContain('<html lang="fa" dir="rtl">');
    expect(html).toContain('name="color-scheme" content="dark"');
    expect(html).not.toMatch(/<style[\s>]|<script>\s*\S|onclick=/);
    expect(html).toContain('src="/research/database-atlas/atlas.js"');
    expect(html).toContain('href="/research/database-atlas/atlas.css"');
    for (const file of ['wrangler.jsonc', 'wrangler.deploy.jsonc']) {
      const text = readFileSync(file, 'utf8');
      expect(text).toContain('"/research/database-atlas"');
      expect(text).toContain('"/research/database-atlas/*"');
    }
    const worker = readFileSync('src/worker.ts', 'utf8');
    expect(worker.indexOf('const atlas = databaseAtlasResponse')).toBeLessThan(worker.indexOf('await resolveDatabaseForRequest'));
  });
  it('publishes structure only with explicit snapshot scope, keys and engine semantics', () => {
    expect(snapshot.tables).toHaveLength(187);
    expect(snapshot.domains).toHaveLength(9);
    expect(snapshot.tables.reduce((n, table) => n + table.columns.length, 0)).toBe(2134);
    expect(snapshot.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(snapshot.scope).toContain('No row data');
    expect(snapshot.tables.some((table) => table.name.endsWith('_fts_data'))).toBe(false);
    const facetCache = snapshot.tables.find((table) => table.name === 'registry_public_facet_state')!;
    expect(facetCache.domain).toBe('Search & analytics');
    expect(facetCache.columns.map(c => c.name)).toEqual(['id','epoch','revision','payload_revision','audience_policy','payload_json']);
    const horses = snapshot.tables.find((table) => table.name === 'horses')!;
    expect(horses.foreignKeys.some((fk) => fk.from === 'father_id' && fk.table === 'horses')).toBe(true);
    for (const table of snapshot.tables) {
      expect(Object.keys(table).sort()).toEqual(['columns', 'description', 'domain', 'foreignKeys', 'indexes', 'name', 'virtual']);
      for (const column of table.columns) expect(Object.keys(column).sort()).toEqual(['default', 'name', 'notNull', 'primaryKeyOrder', 'type']);
    }
  });
});
