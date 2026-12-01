/** @vitest-environment happy-dom */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { atlasHtml as html, atlasClient as client } from '../../src/research/atlas-assets';
import schema from '../../src/research/schema-snapshot.json';

const flush = async () => { for (let n = 0; n < 8; n++) await Promise.resolve(); };
afterEach(() => { vi.unstubAllGlobals(); document.body.replaceChildren(); history.replaceState(null, '', '/'); });
async function boot(ok = true) {
  // This unit fixture evaluates the client explicitly and stubs its fetch.
  // Strip resource loaders BEFORE inserting markup so Happy DOM cannot launch
  // independent native localhost CSS/script fetches. The original HTML, asset
  // URLs, actual loading and strict CSP remain covered by route + Chromium tests.
  const inert = html.slice(html.indexOf('<head>'))
    .replace(/<link\b[^>]*rel="stylesheet"[^>]*>/gi, '')
    .replace(/<script\b[^>]*src="[^"]*"[^>]*><\/script>/gi, '');
  document.documentElement.innerHTML = inert;
  expect(document.querySelector('link[rel="stylesheet"],script[src]')).toBeNull();
  const fetcher = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => ({ ok, json: async () => structuredClone(schema) }));
  vi.stubGlobal('fetch', fetcher);
  window.eval(client);
  await flush();
  return fetcher;
}
describe('scientific atlas interaction', () => {
  it('loads one static snapshot, filters by column/domain, and inspects columns and reverse relationships', async () => {
    const fetcher = await boot();
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher.mock.calls[0][0]).toBe('/research/database-atlas/schema.json');
    expect(document.querySelector('#load-state')!.textContent).toContain('187 tables');
    expect(document.querySelector('#table-detail h3')!.textContent).toBe('horses');
    expect(document.querySelector('#table-detail')!.textContent).toContain('INCOMING RELATIONSHIPS');
    const search = document.querySelector<HTMLInputElement>('#search')!;
    search.value = 'microchip_no'; search.dispatchEvent(new Event('input'));
    const buttons = document.querySelectorAll<HTMLButtonElement>('#table-list button');
    expect(buttons.length).toBeGreaterThan(0);
    buttons[0].click();
    expect(document.querySelector('#table-detail')!.textContent).toContain('microchip_no');
    search.value = 'does_not_exist_976'; search.dispatchEvent(new Event('input'));
    expect(document.querySelector('#table-list')!.textContent).toContain('No matching tables');
    search.value = ''; search.dispatchEvent(new Event('input'));
    const domain = document.querySelector('#domain')! as unknown as HTMLSelectElement;
    domain.value = 'Racing & competition'; domain.dispatchEvent(new Event('change'));
    expect(document.querySelector('#table-list')!.textContent).toContain('racing_results');
    expect(document.querySelector('#table-list')!.textContent).not.toContain('auth_mfa_factors');
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(document.querySelector<HTMLButtonElement>('#csv')!.disabled).toBe(false);
  });
  it('fails closed when snapshot loading fails, never querying a registry data endpoint', async () => {
    const fetcher = await boot(false);
    expect(document.querySelector('#load-state')!.textContent).toContain('could not be loaded');
    expect(document.querySelector('#table-detail')!.textContent).toContain('does not fall back to querying');
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(document.querySelector<HTMLButtonElement>('#csv')!.disabled).toBe(true);
  });
});
