// Run after the root build. This reuses Modern's dev-only browser dependency.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {existsSync} from 'node:fs';
const root=fileURLToPath(new URL('../../../dist/client/',import.meta.url));
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
try {
 for(const [lang,width,status,message] of [
   ['fa',320,429,'اطلاعات سامانه فعلاً در دسترس نیست.'],
   ['en',1366,503,'Registry information is temporarily unavailable.'],
   ['fr',390,429,'Les informations du registre sont temporairement indisponibles.'],
   ['ar',390,429,'معلومات السجل غير متاحة مؤقتًا.']]){
  const p=await browser.newPage({viewport:{width,height:800}});
  let count=0;
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  await p.addInitScript(l=>{
    localStorage.setItem('registry-locale',l);
    localStorage.setItem('registry-frontend','heritage');
    localStorage.setItem('registry-frontend-default-modern-v1','1');
  },lang);
  await p.route('**/*',r=>{
    const path=new URL(r.request().url()).pathname;
    if(path==='/api/platform/meta')count++;
    if(path==='/api/auth/me')return r.fulfill({json:{user:null,permissions:[],csrfToken:null}});
    if(path.startsWith('/api/'))return r.fulfill({status,json:{error:{code:'unavailable',message:'Unavailable'}}});
    const file=root+(path==='/'?'index.html':path.slice(1));
    return existsSync(file)?r.fulfill({path:file}):r.fulfill({status:404});
  });
  await p.goto('https://registry.invalid/');
  const note=p.locator('[role=status]').filter({hasText:message});
  await note.waitFor({timeout:10000});
  const state=await p.evaluate(()=>[document.documentElement.dir,document.documentElement.scrollWidth-innerWidth]);
  console.log(lang,status,count,state,errors);
  assert.deepEqual(state,[['ar','fa'].includes(lang)?'rtl':'ltr',0]);
  assert.equal(count,status===429?1:2);
  assert.deepEqual(errors,[]);
  const retry=p.waitForRequest('**/api/platform/meta');
  await note.locator('button').click();
  await retry;
  await p.close();
 }
} finally {await browser.close()}
