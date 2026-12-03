import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
const { chromium } = await import(process.env.ATLAS_PLAYWRIGHT_MODULE ? pathToFileURL(process.env.ATLAS_PLAYWRIGHT_MODULE).href : 'playwright');
const root = '/research/database-atlas';
const font = '/fonts/v16-Dxxo8j6PP2D_kU2muijlGMWWMmk.woff2';
const files = new Map([['', ['atlas.html', 'text/html']], ['/', ['atlas.html', 'text/html']], ['/atlas.css', ['atlas.css', 'text/css']], ['/atlas.js', ['atlas-client.js', 'text/javascript']], ['/schema.json', ['schema-snapshot.json', 'application/json']]]);
const server = http.createServer(async (req, res) => {
  const pathname = new URL(req.url, 'http://localhost').pathname;
  const entry = pathname.startsWith(root) ? files.get(pathname.slice(root.length)) : null;
  if (!entry && pathname !== font) { res.writeHead(404).end(); return; }
  if (!['GET', 'HEAD'].includes(req.method)) { res.writeHead(405, { Allow: 'GET, HEAD' }).end(); return; }
  // No external fonts or inline code. This is intentionally stricter than production.
  res.writeHead(200, { 'Content-Type': pathname === font ? 'font/woff2' : entry[1]+'; charset=utf-8',
    'Content-Security-Policy': "default-src 'none'; style-src 'self'; font-src 'self'; script-src 'self'; connect-src 'self'; img-src 'self' data:; base-uri 'self'; object-src 'none'",
    'X-Robots-Tag': 'noindex, nofollow, noarchive' });
  if (req.method === 'HEAD') { res.end(); return; }
  res.end(await fs.readFile(pathname === font ? path.resolve('public'+font) : path.resolve('src/research', entry[0])));
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const base = 'http://127.0.0.1:' + server.address().port + root;
await fs.mkdir('artifacts', { recursive: true });
const browser = await chromium.launch({ headless: true });
const errors = [], checks = [];
const observe = page => {
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !m.text().includes('favicon.ico')) errors.push(m.text()); });
};
const ready = page => page.waitForFunction(() => document.querySelector('#csv').disabled === false);
const noOverflow = page => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
try {
  const desktop = await browser.newPage({ viewport: { width: 1440, height: 1100 }, deviceScaleFactor: 1 });observe(desktop);
  await desktop.goto(base);await ready(desktop);await desktop.evaluate(() => document.fonts.ready);
  assert.equal(await desktop.locator('html').getAttribute('lang'), 'fa');assert.equal(await desktop.locator('html').getAttribute('dir'), 'rtl');
  assert.equal(await desktop.locator('#table-list button').count(), 187);
  assert.ok((await desktop.locator('#table-detail').innerText()).includes('ارجاع‌های ورودی'));
  assert.equal(await desktop.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgb(11, 17, 24)');
  await desktop.screenshot({ path: 'artifacts/database-atlas-desktop-fa.png', fullPage: true });
  await desktop.locator('#search').fill('ریزتراشه');assert.ok(await desktop.locator('#table-list button').count() > 0);
  // Search may match several translated table descriptions; select the known
  // canonical table explicitly rather than assuming alphabetical first match.
  await desktop.locator('#table-select').selectOption('horses');assert.ok((await desktop.locator('#table-detail').innerText()).includes('microchip_no'));
  await desktop.locator('#clear-search').click();await desktop.locator('#domain').selectOption('Racing & competition');
  assert.ok((await desktop.locator('#table-list').innerText()).includes('racing_results'));
  await desktop.locator('#domain').selectOption('');await desktop.locator('[data-table="horses"]').click();
  assert.equal(await desktop.locator('#table-detail h3').innerText(), 'horses');
  // Switch language without losing selected table, filters or triggering another schema fetch.
  let extraSchemaRequests=0;desktop.on('request',r=>{if(r.url().endsWith('/schema.json'))extraSchemaRequests++;});
  await desktop.locator('#language').click();
  assert.equal(await desktop.locator('html').getAttribute('lang'),'en');assert.equal(await desktop.locator('html').getAttribute('dir'),'ltr');
  assert.ok((await desktop.locator('#table-detail').innerText()).includes('INCOMING RELATIONSHIPS'));assert.equal(extraSchemaRequests,0);
  assert.equal(await noOverflow(desktop),true);
  await desktop.screenshot({ path: 'artifacts/database-atlas-desktop-en.png', fullPage: true });
  const download=desktop.waitForEvent('download');await desktop.locator('#csv').click();await (await download).saveAs('artifacts/database-atlas-dictionary.csv');
  const csv=await fs.readFile('artifacts/database-atlas-dictionary.csv','utf8');assert.ok(csv.includes('declared_not_null')&&csv.includes('father_id'));
  for (const width of [320,360,390,768]) {
    const mobile=await browser.newPage({ viewport:{width,height:844},deviceScaleFactor:1 });observe(mobile);
    await mobile.goto(base);await ready(mobile);assert.equal(await noOverflow(mobile),true);
    await mobile.locator('#table-select').selectOption('registry_public_facet_state');
    assert.equal(await mobile.locator('#table-detail h3').innerText(),'registry_public_facet_state');assert.equal(await noOverflow(mobile),true);
    if(width<=760)assert.equal(await mobile.locator('#table-browser').getAttribute('open'),null);
    await mobile.locator('#search').fill('does_not_exist_976');assert.ok((await mobile.locator('#table-list').innerText()).includes('جدولی مطابق'));
    await mobile.locator('#clear-search').click();
    if(width===390){await mobile.screenshot({path:'artifacts/database-atlas-mobile-fa.png',fullPage:true});}
    await mobile.locator('#language').click();assert.equal(await mobile.locator('html').getAttribute('dir'),'ltr');assert.equal(await noOverflow(mobile),true);
    if(width===390)await mobile.screenshot({path:'artifacts/database-atlas-mobile-en.png',fullPage:true});
    checks.push({width,locales:['fa-RTL','en-LTR'],nativeTablePicker:true,boundedList:true,horizontalPageOverflow:false});await mobile.close();
  }
  // Shareable English deep link; malformed anchors remain inert.
  await desktop.goto(base+'?lang=en#table/horse_identifiers');await ready(desktop);
  assert.equal(await desktop.locator('#table-detail h3').innerText(),'horse_identifiers');
  await desktop.goto(base+'#table/%E0%A4%A');await ready(desktop);assert.equal(await desktop.locator('#table-detail h3').innerText(),'horses');
  // Failure/retry never switches to live registry APIs.
  const broken=await browser.newPage();broken.on('pageerror',e=>errors.push(e.message));let refuse=true;
  await broken.route('**/schema.json',route=>refuse?route.fulfill({status:503,body:'unavailable'}):route.continue());
  await broken.goto(base);await broken.locator('#retry').waitFor({state:'visible'});assert.equal(await broken.locator('#csv').isDisabled(),true);
  refuse=false;await broken.locator('#retry').click();await ready(broken);await broken.close();
  assert.deepEqual(errors,[]);
  const result={passed:true,desktop:'1440x1100',mobile:checks,tables:187,defaultLanguage:'fa',defaultDirection:'rtl',theme:'dark',csp:'strict same-origin; no inline code; local font',csvDownload:true,languageSwitchWithoutRefetch:true,deepLinks:true,failureRetry:true,horizontalOverflow:false,browserErrors:errors};
  await fs.writeFile('artifacts/database-atlas-browser-receipt.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result));
} finally {await browser.close();await new Promise(resolve=>server.close(resolve));}
