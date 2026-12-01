import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
const { chromium } = await import(process.env.ATLAS_PLAYWRIGHT_MODULE ? pathToFileURL(process.env.ATLAS_PLAYWRIGHT_MODULE).href : 'playwright');
const root = '/research/database-atlas';
const files = new Map([['', ['atlas.html', 'text/html']], ['/', ['atlas.html', 'text/html']], ['/atlas.css', ['atlas.css', 'text/css']], ['/atlas.js', ['atlas-client.js', 'text/javascript']], ['/schema.json', ['schema-snapshot.json', 'application/json']]]);
const server = http.createServer(async (req, res) => {
  const entry = files.get(new URL(req.url, 'http://localhost').pathname.slice(root.length));
  if (!entry) { res.writeHead(404).end(); return; }
  // Stricter than production: any accidental inline code or remote asset fails.
  res.writeHead(200, { 'Content-Type': entry[1] + '; charset=utf-8', 'Content-Security-Policy': "default-src 'none'; style-src 'self'; script-src 'self'; connect-src 'self'; img-src 'self' data:; base-uri 'self'; object-src 'none'", 'X-Robots-Tag': 'noindex, nofollow, noarchive' });
  res.end(await fs.readFile(path.resolve('src/research', entry[0])));
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const base = 'http://127.0.0.1:' + server.address().port + root;
await fs.mkdir('artifacts', { recursive: true });
const browser = await chromium.launch({ headless: true });
const errors = [];
try {
  const desktop = await browser.newPage({ viewport: { width: 1440, height: 1100 }, deviceScaleFactor: 1 });
  desktop.on('pageerror', (error) => errors.push(error.message));
  desktop.on('console', (message) => { if (message.type() === 'error' && !message.text().includes('favicon.ico')) errors.push(message.text()); });
  await desktop.goto(base);
  await desktop.getByRole('status').waitFor();
  await desktop.waitForFunction(() => document.querySelector('#load-state').textContent.includes('186 tables'));
  await desktop.screenshot({ path: 'artifacts/database-atlas-desktop.png', fullPage: true });
  assert.equal(await desktop.locator('#table-list button').count(), 186);
  await desktop.locator('#search').fill('microchip_no');
  assert.ok(await desktop.locator('#table-list button').count() > 0);
  await desktop.locator('#table-list button').first().click();
  assert.ok((await desktop.locator('#table-detail').innerText()).includes('microchip_no'));
  await desktop.locator('#search').fill('');
  await desktop.locator('#domain').selectOption('Racing & competition');
  assert.ok((await desktop.locator('#table-list').innerText()).includes('racing_results'));
  await desktop.locator('#domain').selectOption('');
  await desktop.locator('[data-table="horses"]').click();
  assert.equal(await desktop.locator('#table-detail h3').innerText(), 'horses');
  const download = desktop.waitForEvent('download');
  await desktop.locator('#csv').click();
  await (await download).saveAs('artifacts/database-atlas-dictionary.csv');
  const csv = await fs.readFile('artifacts/database-atlas-dictionary.csv', 'utf8');
  assert.ok(csv.includes('declared_not_null') && csv.includes('father_id'));
  assert.equal(await desktop.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
  mobile.on('pageerror', (error) => errors.push(error.message));
  await mobile.goto(base);
  await mobile.waitForFunction(() => document.querySelector('#load-state').textContent.includes('186 tables'));
  assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  await mobile.screenshot({ path: 'artifacts/database-atlas-mobile.png', fullPage: true });
  assert.deepEqual(errors, []);
  const result = { passed: true, desktop: '1440x1100', mobile: '390x844', tables: 186, csp: 'strict same-origin, no inline code', csvDownload: true, horizontalOverflow: false, browserErrors: errors };
  await fs.writeFile('artifacts/database-atlas-browser-receipt.json', JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result));
} finally { await browser.close(); await new Promise((resolve) => server.close(resolve)); }
