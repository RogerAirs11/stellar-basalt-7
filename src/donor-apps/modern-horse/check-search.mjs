// Run after npm run build. All browser traffic is fulfilled locally.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {existsSync} from 'node:fs';
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
try {
for(const [lang,width] of [['en',1366],['fa',390]]){
 const p=await browser.newPage({viewport:{width,height:844}});
 const errors=[],queries=[],exact=[];
 let permissions=['quality.read'];
 p.setDefaultTimeout(7000);
 p.on('pageerror',e=>errors.push(e.message));
 await p.addInitScript(l=>{localStorage.setItem('lang',l);localStorage.setItem('role','federation')},lang);
 await p.route('**/*',r=>{
  const req=r.request(),path=new URL(req.url()).pathname;
  if(path.startsWith('/f/modern-horse/')){
   const file=fileURLToPath(new URL('../../../public'+path+(path.endsWith('/')?'index.html':''),import.meta.url));
   if(existsSync(file))return r.fulfill({path:file});
  }
  const json=data=>r.fulfill({json:data});
  if(path==='/api/auth/me')return json({user:{id:'test',email:'test@example.org',display_name:'Test',role:'user'},permissions,csrfToken:'test'});
  if(path==='/api/horses'){
   const params=new URL(req.url()).searchParams;
   if(params.get('limit')!=='25')return json({rows:[],total:0});
   queries.push(params);const offset=Number(params.get('offset'));
   return json({rows:[{id:offset+1,name_latin:'Test',name_native:'آذر'}],total:26,offset,nextOffset:offset?null:25,previousOffset:offset?0:null});
  }
  if(path==='/api/search/exact-identifier'){
   exact.push(new URL(req.url()).searchParams.get('value'));
   return json({matched:1,results:[{id:21,name_latin:'Horse21',active:true}]});
  }
  return r.fulfill({status:503,json:{error:'fixture'}});
 });
 const base='https://registry.invalid/f/modern-horse/';
 try{
  await p.goto(base+'#/horses/advanced');
  await p.waitForSelector('a[href="#/horses/1"]');
  await p.fill('input[name=yearFrom]','۲۰۲۰');
  await p.fill('input[name=yearTo]','۲۰۱۰');
  await p.click('form .btn-gold');await p.waitForSelector('p[role=alert]');
  assert.equal(queries.length,1);
  await p.fill('input[name=yearTo]','۲۰۲۴');
  await p.check('input[name=hasSire]');await p.click('form .btn-gold');
  await p.waitForSelector('a[href*="offset=25"]');
  assert.equal(queries.at(-1).get('yearFrom'),'2020');
  assert.equal(queries.at(-1).get('hasSire'),'1');
  await p.click('a[href*="offset=25"]');await p.waitForSelector('a[href="#/horses/26"]');
  await p.goBack();await p.waitForSelector('a[href="#/horses/1"]');
  await p.goto(base+'#/admin/tools');
  await p.waitForSelector('.duplicate-exact-lookup');
  assert.equal(await p.locator('.duplicate-filter-row select').count(),1);
  await p.fill('.duplicate-exact-lookup input','0091');await p.click('.duplicate-exact-lookup button');
  await p.waitForSelector('.duplicate-exact-lookup li');assert.deepEqual(exact,['0091']);
  await p.fill('.duplicate-exact-lookup input','0092');assert.equal(await p.locator('.duplicate-exact-lookup li').count(),0);
  await p.click('.as-tab-btn[data-zone=queue]');await p.waitForURL('**/#/admin/queue');await p.waitForSelector('.as-tab-btn[data-zone=queue].is-active');
  await p.goBack();await p.waitForSelector('.duplicate-exact-lookup');
  permissions=['horse.edit'];await p.reload();await p.waitForSelector('.duplicate-workbench-panel');
  assert.equal(await p.locator('.duplicate-exact-lookup').count(),0);
  assert.deepEqual(errors,[]);console.log(lang,width,'passed');
 }catch(e){console.log((await p.locator('body').innerText()).slice(-650),errors);throw e}
 await p.close();
}
}finally{await browser.close()}
