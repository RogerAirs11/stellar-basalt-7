// Run after npm run build. Requires Playwright Chromium; network is intercepted
// in the browser, and only a new synthetic SQLite fixture can reach the Worker.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {execFileSync}=require('node:child_process');
const {chromium}=require('playwright');
require('./lib/register-typescript.cjs');
const worker=require('../src/worker.ts').default;
const {openLocalSqlite}=require('../src/db/localSqlite.ts');
const root=path.resolve(__dirname,'..');
const assets=fs.realpathSync(path.join(root,'dist/client'));
const origin='https://registry.invalid';
const modern=origin+'/f/modern-horse/';
const contentType={'.js':'text/javascript','.css':'text/css','.html':'text/html;charset=utf-8','.json':'application/json','.woff2':'font/woff2','.webp':'image/webp','.svg':'image/svg+xml','.avif':'image/avif'};

async function run(){
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'registry-browser-'));
  const file=path.join(tmp,'synthetic.sqlite');
  let browser;
  try{
    execFileSync('python',['tools/create-demo-database.py','--output',file],{cwd:root});
    execFileSync('python',['tools/create-demo-database.py','--check','--output',file],{cwd:root});
    const db=openLocalSqlite(file);
    // Install the public summary only in this disposable, validated demo.
    execFileSync('python',['-c',`import sys,sqlite3
sys.path.insert(0,'tools')
import public_meta_protocol as m, prepare_public_meta as p
c=sqlite3.connect(sys.argv[1]); c.executescript(m.INSTALL_SQL)
e,r=c.execute('SELECT epoch,revision FROM registry_public_meta_state WHERE id=1').fetchone()
params=m.publication_params(p.compute_public_meta_from_sqlite(c),e,r)
if c.execute(m.PUBLISH_SQL,params).rowcount!=1: raise RuntimeError('missing demo metadata')
c.commit(); c.close()`,file],{cwd:root});
    await db.exec('PRAGMA query_only=ON');
    const env={DB:db,APP_ENV:'local',DB_PROVIDER_MODE:'d1_only',REGISTRY_DATASET_KIND:'synthetic',SESSION_COOKIE_NAME:'test-only'};
    browser=await chromium.launch(process.env.REGISTRY_CHROMIUM_BIN ? {executablePath:process.env.REGISTRY_CHROMIUM_BIN,args:['--disable-dev-shm-usage']} : {});
    const page=await browser.newPage({reducedMotion:'reduce',serviceWorkers:'block'});
    page.setDefaultTimeout(10000);
    const calls=[],errors=[],cases=[];
    page.on('pageerror',err=>errors.push(err.name));
    await page.route('**/*',async route=>{
      const req=route.request(),u=new URL(req.url());
      if(u.origin!==origin || req.method()!=='GET')return route.abort();
      if(u.pathname.startsWith('/api/')){
        calls.push(u);
        const response=await worker.fetch(new Request(u),env);
        return route.fulfill({status:response.status,body:Buffer.from(await response.arrayBuffer()),headers:Object.fromEntries(response.headers)});
      }
      let p=path.resolve(assets,'.'+decodeURIComponent(u.pathname));
      if(!p.startsWith(assets+path.sep)&&p!==assets)return route.abort();
      if(fs.existsSync(p)&&fs.statSync(p).isDirectory())p=path.join(p,'index.html');
      if(!fs.existsSync(p))p=path.join(assets,'index.html');
      if(!fs.realpathSync(p).startsWith(assets+path.sep))return route.abort();
      return route.fulfill({path:p,contentType:contentType[path.extname(p)]||'application/octet-stream'});
    });
    await page.goto(modern);
    for(const width of [320,360,390,768,1024,1440])for(const lang of ['fa','en'])for(const mode of ['light','dark'])for(const style of ['modern','classic']){
      await page.setViewportSize({width,height:width<600?820:960});
      await page.evaluate(({lang,mode,style})=>{localStorage.setItem('lang',lang);localStorage.setItem('eq-mode',mode);localStorage.setItem('eq-style',style);},{lang,mode,style});
      await page.reload({waitUntil:'domcontentloaded'});
      await page.waitForSelector('#mh-home-search');
      const metrics=await page.evaluate(async()=>{
        await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
        const doc=document.documentElement;
        const clipped=[...document.querySelectorAll('.mh-module,.mh-search-line,.mh-hero-content,.mh-actions,.mh-foot')].filter(n=>n.scrollWidth>n.clientWidth+2).length;
        const offscreen=[...document.querySelectorAll('header button,header a')].filter(el=>{const rect=el.getBoundingClientRect();return rect.width>0 && (rect.x < -1 || rect.right>innerWidth+1)}).length;
        return {dir:doc.dir,overflow:doc.scrollWidth-innerWidth,button:Math.round(document.querySelector('.mh-primary').getBoundingClientRect().height),modules:document.querySelectorAll('.mh-module').length,style:doc.dataset.style,dark:doc.classList.contains('dark'),clipped,offscreen};
      });
      const test={width,lang,mode,style,...metrics};cases.push(test);
      assert.ok(metrics.overflow<=1 && metrics.modules===6 && metrics.dir===(lang==='fa'?'rtl':'ltr') && metrics.button>=44 && !metrics.clipped && !metrics.offscreen && metrics.style===style && metrics.dark===(mode==='dark'),JSON.stringify(test));
      if(width===320 && style==='modern' && mode==='light'){
        const toggle=page.locator('header button[lang]');await toggle.focus();await page.keyboard.press('Enter');
        await page.waitForFunction(l=>document.documentElement.lang!==l,lang);
      }
    }
    assert.equal(calls.length,0,'Modern startup must not load registry data');
    await page.fill('#mh-home-search','Cedar');await page.waitForTimeout(500);assert.equal(calls.length,0);
    await page.press('#mh-home-search','Enter');await page.waitForSelector('.mh-record');
    assert.deepEqual(calls.splice(0).map(u=>u.pathname),['/api/search']);
    await page.locator('.mh-record').first().click();await page.waitForFunction(()=>document.body.innerText.includes('Cedar') && location.hash.includes('/horses/'));
    await page.waitForLoadState('networkidle');calls.length=0;
    await page.goto(modern);await page.locator('.mh-foot button').click();await page.waitForSelector('.mh-stats dl');
    assert.deepEqual(calls.splice(0).map(u=>u.pathname),['/api/registry/public-stats']);
    await page.goto(modern+'#/horses?browse=preview');await page.waitForFunction(()=>document.body.innerText.includes('DEMO'));
    assert.deepEqual(calls.splice(0).map(u=>[u.searchParams.get('pageMode'),u.searchParams.get('limit')]),[['preview-v1','24']]);
    await page.goto(modern+'#/horses?browse=pages');await page.getByRole('button',{name:'Next',exact:true}).click();
    await page.waitForFunction(()=>document.body.innerText.includes('Last page'));
    assert.equal(calls.length,2);assert.ok(calls[1].searchParams.has('cursor'));assert.deepEqual(errors,[]);
    console.log(`PASS: ${cases.length} Modern layouts, compact language toggle, explicit search, profile, statistics, preview and signed paging`);
  }finally{await browser?.close();fs.rmSync(tmp,{recursive:true,force:true});}
}
run().catch(err=>{console.error(err);process.exitCode=1});
