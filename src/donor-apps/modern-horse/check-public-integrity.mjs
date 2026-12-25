// Run after npm run build. All browser traffic is fulfilled locally.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {existsSync} from 'node:fs';
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
try {
for(const [lang,width] of [['en',1366],['fa',390]]){
 const p=await browser.newPage({viewport:{width,height:844}});
 const errors=[];let withdrawn=false,stale=true;
 p.setDefaultTimeout(7000);
 p.on('pageerror',e=>errors.push(e.message));
 await p.addInitScript(l=>{localStorage.setItem('lang',l);localStorage.setItem('role','federation')},lang);
 await p.route('**/*',r=>{
  const req=r.request(),path=new URL(req.url()).pathname;
  if(path.startsWith('/f/modern-horse/')){
   const file=fileURLToPath(new URL('../../../public'+path+(path.endsWith('/')?'index.html':''),import.meta.url));
   if(existsSync(file))return r.fulfill({path:file});
  }
  const horse={id:7001,name_latin:'Fixture Mare',birth_year:2010,sex_desc:'Mare'};
  const json=data=>r.fulfill({json:data});
  if(path==='/api/auth/me')return json({user:null,permissions:[],csrfToken:null});
  if(path==='/api/platform/meta')return json({capabilities:{},statsSource:'public-meta',stats:{horses:100,horsesWithBothParents:70,horsesWithDnaData:5}});
  if(path==='/api/quality/summary')return json({summarySource:'live-public-sql',openIssues:45,topIssueCodes:[{value:'BIRTH_YEAR_OUTLIER',count:15}]});
  if(path==='/api/analytics/registry')return stale?r.fulfill({status:409,json:{error:{code:'analytics_stale'}}}):json({horseCount:100,generatedAt:'2026-01-01T00:00:00Z',people:{name:'Private'},dataCoverage:{fields:[{key:'registration',count:70},{key:'sex',count:9},{key:'breed',count:91},{key:'owner',count:50}]}});
  if(path==='/api/horses')return json({rows:[horse],total:1});
  if(path==='/api/horses/7001'&&!withdrawn)return json({horse});
  if(path==='/api/horses/7002')return json({horse:{...horse,name_latin:'Wrong subject'}});
  if(path.endsWith('/pedigree'))return json({tree:{horse,parents:[]}});
  if(path.endsWith('/coefficients'))return json({horseId:7001,depth:7,status:'ok',inbreedingPercent:0,pedigreeCompletenessPercent:0,zeroWithinIncompleteAncestry:true});
  return r.fulfill({status:404,json:{error:{code:'not_found'}}});
 });
 const base='https://registry.invalid/f/modern-horse/#';
 await p.goto(base+'/horses/coverage');
 await p.waitForSelector('[data-surface=public-registry-counters] progress');
 assert.equal(await p.locator('[data-surface=public-registry-counters] progress').count(),1);
 stale=false;await p.getByText(/Current public snapshot unavailable|گزارش عمومی به‌روز/).click();
 await p.waitForSelector('[data-surface=aggregate-coverage]');
 // Some isolated Chromium runtimes cancel file writes. In those environments
 // check the actual export Blob and download event without claiming disk I/O.
 const memoryOnly=process.env.CHECK_BLOB_ONLY==='1';
 if(memoryOnly)await p.evaluate(()=>{
   const create=URL.createObjectURL.bind(URL);
   URL.createObjectURL = blob=>{ window.downloadText=blob.text();return create(blob) };
 });
 const download=p.waitForEvent('download');await p.click('[data-surface=aggregate-coverage] button');
 const event=await download;
 assert.equal(event.suggestedFilename(),'registry-coverage.json');
 const file=JSON.parse(memoryOnly ? await p.evaluate(()=>window.downloadText)
   : (await import('node:fs')).readFileSync(await event.path(),'utf8'));
 assert.deepEqual(file.coverage,[{field:'registration',count:70,percent:70}]);
 assert.ok(!JSON.stringify(file).includes('Private'));
 await p.goto(base+'/horses/7001');await p.waitForSelector('main [data-photo-placeholder]');
 const seven=p.waitForResponse(r=>r.url().endsWith('/pedigree/coefficients?depth=7'));
 await p.goto(base+'/horses/7001/pedigree');await seven;
 await p.goto(base+'/horses/7001');withdrawn=true;
 await p.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
 await p.getByText(/Horse not found|اسب یافت نشد/).first().waitFor();
 assert.equal(await p.getByText('Fixture Mare').count(),0);
 await p.goto(base+'/horses/7002');await p.getByText(/Unable to load horse record|خطا در دریافت پرونده/).first().waitFor();
 assert.equal(await p.getByText('Wrong subject').count(),0);
 assert.deepEqual(errors,[]);await p.close();console.log(lang,width,'public integrity passed');
}
}finally{await browser.close()}
