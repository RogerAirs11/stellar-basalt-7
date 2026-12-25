// Run after npm run build. All browser traffic is fulfilled locally.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {existsSync} from 'node:fs';
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
try {
for(const [lang,width] of [['en',1366],['fa',390]]){
 const p=await browser.newPage({viewport:{width,height:844}});
 const errors=[],writes=[];
 p.setDefaultTimeout(7000);
 p.on('pageerror',e=>errors.push(e.message));
 let user=null,permissions=[],meta=true;
 const session=()=>({user,permissions,csrfToken:user?'fixture-token':null});
 await p.addInitScript(l=>{localStorage.setItem('lang',l);localStorage.setItem('role','federation')},lang);
 await p.route('**/*',r=>{
  const req=r.request(),path=new URL(req.url()).pathname;
  if(path.startsWith('/f/modern-horse/')){
   const file=fileURLToPath(new URL('../../../public'+path+(path.endsWith('/')?'index.html':''),import.meta.url));
   if(existsSync(file))return r.fulfill({path:file});
  }
  const json=data=>r.fulfill({json:data});
  if(path==='/api/auth/me')return json(session());
  if(path==='/api/auth/login'){
   user={id:'fixture',display_name:'Test user',email:'test@example.org',role:'user'};
   permissions=['change.create','change.read_own'];return json(session());
  }
  if(meta&&path==='/api/platform/meta')return json({capabilities:{change_requests:true}});
  if(path==='/api/change-requests/mine')return json({requests:[]});
  if(path==='/api/change-requests'&&req.method()==='POST'){
   writes.push([req.headers()['x-csrf-token'],req.postDataJSON()]);
   return json({request:{id:'test-1',status:'draft',content_revision:1}});
  }
  return r.fulfill({status:503,json:{error:'fixture_unavailable'}});
 });
 const base='https://registry.invalid/f/modern-horse/';
 try{
  await p.goto(base+'#/horses/register');
  await p.fill('.mh-desk input[type=email]','test@example.org');
  await p.fill('.mh-desk input[type=password]','fake-example');
  await p.click('.mh-desk .h-mod-auth-form button.h-mod-action');
  await p.fill('.submission-fields input[dir=rtl] >> nth=0','آذر');
  await p.getByText(lang==='en'?'Save as draft':'ذخیره پیش‌نویس',{exact:true}).first().click();
  await p.getByText(lang==='en'?'Draft saved to your account.':'پیش‌نویس در حساب شما ذخیره شد.',{exact:true}).first().waitFor();
  assert.equal(writes.length,1);
  const [[token,body]]=writes;
  assert.equal(token,'fixture-token');assert.equal(body.submission.name_native,'آذر');
  assert.equal(body.submit,false);assert.ok(body.idempotency_key);
  assert.equal(p.url(),base+'#/horses/register');
  permissions=[];await p.reload();await p.waitForSelector('.desk-dormant-note');
  assert.equal(await p.locator('.submission-form').count(),0);
  await p.click('.mh-desk a[href="#/dashboard/services"]');
  await p.waitForSelector('.mh-desk a[href="#/dashboard/directory"]');
  await p.goBack();await p.waitForSelector('.desk-dormant-note');
  meta=false;await p.reload();await p.getByText(/Could not check registry|وضعیت سامانه ثبت/).waitFor();
  assert.equal(writes.length,1);assert.deepEqual(errors,[]);
  console.log(lang,width,'passed');
 }catch(e){console.log((await p.locator('body').innerText()).slice(-650),errors);throw e}
 await p.close();
}
}finally{await browser.close()}
