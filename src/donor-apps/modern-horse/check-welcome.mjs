import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {existsSync} from 'node:fs';
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
const root=fileURLToPath(new URL('../../../public/',import.meta.url));
try {
 for(const [lang,width,mode,style] of [
   ['fa',320,'dark','modern'],['fa',390,'light','modern'],['en',360,'dark','modern'],
   ['en',1366,'light','modern'],['fa',1280,'dark','modern'],['fa',360,'dark','classic'],
   ['en',1024,'light','classic'],['en',768,'dark','modern']]){
  const page=await browser.newPage({viewport:{width,height:800}, reducedMotion:'reduce'});
  const api=[],errors=[],images=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(p=>Object.entries(p).forEach(([k,v])=>localStorage.setItem(k,v)),{lang,'eq-mode':mode,'eq-style':style});
  await page.route('**/*',r=>{
   const path=new URL(r.request().url()).pathname;
   if(path.endsWith('.jpg')) images.push(path);
   if(path.startsWith('/api/')) {
    api.push(path);
    return r.fulfill({json:{stats:{horses:91286},user:null,permissions:[]}});
   }
   const file=root+path.slice(1)+(path.endsWith('/')?'index.html':'');
   return existsSync(file)?r.fulfill({path:file}):r.fulfill({status:404});
  });
  await page.goto('https://registry.invalid/f/modern-horse/#/');
  await page.locator('main h1').first().waitFor({timeout:5000});
  await page.evaluate(()=>document.fonts.ready);
  if (width>=768 && style==='modern') {
    await page.locator('main img[src$=".jpg"]').first().evaluate(img=>img.decode());
  }
  const state=await page.evaluate(()=>({
    dir:document.documentElement.dir,dark:document.documentElement.classList.contains('dark'),
    style:document.documentElement.dataset.style,
    overflow:Math.max(...['html','main','main form'].map(s=>{const e=document.querySelector(s);return e.scrollWidth-e.clientWidth})),
    search:document.querySelector('main form button').offsetHeight
  }));
  console.log(lang,width,state,api,errors);
  if(process.env.CAPTURE)await page.screenshot({path:process.env.CAPTURE+width+lang+'.png'});
  if(!process.env.BASELINE){
    assert.equal(state.dir,lang==='fa'?'rtl':'ltr');
    assert.equal(state.style,style);
    assert.equal(state.dark,mode==='dark');
    assert.equal(state.overflow,0);
    assert.ok(state.search>=44);
    assert.deepEqual(errors,[]);
    if(style==='modern' && width<768)assert.ok(!images.some(p=>p.endsWith('/32286997.jpg')));
    assert.ok(!api.some(x=>['/api/horses','/api/platform/meta'].includes(x)));
  }
  await page.close();
 }
} finally {await browser.close()}
