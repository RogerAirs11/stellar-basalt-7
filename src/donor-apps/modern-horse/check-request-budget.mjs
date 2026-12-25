// Run after npm run build. All browser traffic is fulfilled locally.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {existsSync} from 'node:fs';
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
try {
for(const [lang,width] of [['en',1366],['fa',390]]){
 const p=await browser.newPage({viewport:{width,height:844}});
 const errors=[];const browse=[];const searches=[];
 p.setDefaultTimeout(7000);
 p.on('pageerror',e=>errors.push(e.message));
 await p.addInitScript(l=>{localStorage.setItem('lang',l);localStorage.setItem('role','federation')},lang);
 await p.route('**/*',r=>{
  const req=r.request(),path=new URL(req.url()).pathname;
  if(path.startsWith('/f/modern-horse/')){
   const file=fileURLToPath(new URL('../../../public'+path+(path.endsWith('/')?'index.html':''),import.meta.url));
   if(existsSync(file))return r.fulfill({path:file});
  }
  if(path==='/api/horses'){
    browse.push(new URL(req.url()).searchParams);
    return r.fulfill({json:{total:90000,offset:0,rows:Array.from({length:96},(_,i)=>({id:7001+i,name_latin:`Fixture ${i}`,sex_desc:'Mare',birth_year:2010}))}});
  }
  if(path==='/api/platform/meta')return r.fulfill({json:{capabilities:{},stats:{horses:90000}}});
  if(path==='/api/search'){
    searches.push(new URL(req.url()).searchParams.get('q'));
    return r.fulfill({json:{results:[{id:7099,name_latin:'Fixture Match',sex_desc:'Mare',birth_year:2015}]}});
  }
  if(path==='/api/auth/me')return r.fulfill({json:{user:null,permissions:[],csrfToken:null}});
  return r.fulfill({status:404,json:{error:{code:'not_found'}}});
 });
 const base='https://registry.invalid/f/modern-horse/#';
 await p.goto(base+'/');await p.waitForSelector('main h1');
 await p.goto(base+'/services/process');await p.waitForSelector('article a[href="#/sport/events"]');
 assert.equal(browse.length,0,'non-browse routes must not load the registry');
 await p.goto(base+'/horses?q=Fixture');await p.getByText('Fixture Match').first().waitFor();
 assert.equal(browse.length,0,'search deep link must skip 96-row browse preview');
 assert.equal(searches.length>=1,true,'search deep link must query /api/search');
 await p.goto(base+'/horses');await p.getByText(/Fixture \d+/).first().waitFor();
 await p.goto(base+'/breeding');await p.waitForSelector('main button[aria-expanded]');
 assert.equal(browse.length,1);assert.equal(browse[0].get('sort'),'completeness');assert.equal(browse[0].get('limit'),'96');assert.equal(browse[0].get('offset'),'0');
 assert.deepEqual(errors,[]);console.log(lang,width,'0 speculative pages; 1 bounded preview');await p.close();
}
}finally{await browser.close()}
