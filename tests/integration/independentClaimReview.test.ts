import {expect,it} from 'vitest';
import {openRealDatabase,makeSession,seedUser,authedRequest} from '../helpers/realDatabase';
import worker from '../../src/worker';

it('requires an independent claim decision and distinguishes a scoped grant from a transfer',async()=>{
 const db=await openRealDatabase();
 await seedUser(db,'applicant','admin');await seedUser(db,'other','admin');
 const applicant=await makeSession(db,'applicant'),other=await makeSession(db,'other');
 await db.exec("INSERT INTO horses(id,name_latin) VALUES(101,'Fictional sample');INSERT INTO horse_claims(id,horse_id,claimant_user_id,evidence_json) VALUES('sample',101,'applicant','{}')");
 const limiter={limit:async()=>({success:true})};
 const review=(session:typeof applicant)=>(worker as unknown as {fetch:(req:Request,env:unknown)=>Promise<Response>}).fetch(
  authedRequest('/api/admin/claims/sample/review',{decision:'approved',note:'Synthetic reference checked'},{session}),
  {DB:db,APP_ENV:'production',DB_PROVIDER_MODE:'d1_only',SESSION_COOKIE_NAME:'hr_session',ASSETS:{fetch:async()=>new Response('unused')},PUBLIC_RATE_LIMITER:limiter,AUTH_RATE_LIMITER:limiter,EXPENSIVE_RATE_LIMITER:limiter,WRITE_RATE_LIMITER:limiter,ACCOUNT_RATE_LIMITER:limiter});
 const denied=await review(applicant);
 expect(denied.status).toBe(403);
 expect(await db.prepare("SELECT status FROM horse_claims WHERE id='sample'").first()).toMatchObject({status:'pending'});
 const approved=await review(other);
 expect(approved.status).toBe(200);
 expect(await approved.json()).toMatchObject({accessGranted:true,canonicalApplied:false,workflowEffect:'review_only'});
 expect((await review(other)).status).toBe(409);
});

it('limits a mandate to one account and horse and removes it immediately on revocation',async()=>{
 const db=await openRealDatabase();
 const limiter={limit:async()=>({success:true})};
 const env={DB:db,APP_ENV:'production',DB_PROVIDER_MODE:'d1_only',SESSION_COOKIE_NAME:'hr_session',ASSETS:{fetch:async()=>new Response('unused')},PUBLIC_RATE_LIMITER:limiter,AUTH_RATE_LIMITER:limiter,EXPENSIVE_RATE_LIMITER:limiter,WRITE_RATE_LIMITER:limiter,ACCOUNT_RATE_LIMITER:limiter};
 for(const id of ['owner','other','admin'])await seedUser(db,id,id==='admin'?'admin':'owner');
 const owner=await makeSession(db,'owner'),other=await makeSession(db,'other'),admin=await makeSession(db,'admin');
 await db.exec("INSERT INTO horses(id,name_latin) VALUES(101,'First'),(102,'Second');INSERT INTO horse_claims(id,horse_id,claimant_user_id,evidence_json) VALUES('sample',101,'owner','{}')");
 const call=(session:typeof owner,path:string,body?:unknown)=>(worker as unknown as {fetch:(req:Request,env:unknown)=>Promise<Response>}).fetch(authedRequest('/api/'+path,body,{session}),env);
 const ownership={request_type:'ownership',summary:'Review representation record A'};
 expect((await call(admin,'change-requests',ownership)).status).toBe(400);
 const filed=await call(admin,'change-requests',{...ownership,horse_id:101});
 expect(filed.status).toBe(201);
 const {request}=await filed.json() as {request:{id:string}};
 const reviewPath=`admin/change-requests/${request.id}/review`;
 const decision={decision:'approved',note:'Review of reference only'};
 expect((await call(admin,reviewPath,decision)).status).toBe(403);
 await seedUser(db,'independent','admin');
 const reviewed=await call(await makeSession(db,'independent'),reviewPath,decision);
 expect(reviewed.status).toBe(200);
 expect(await reviewed.json()).toMatchObject({canonicalApplied:false});
 expect(await db.prepare('SELECT COUNT(*) n FROM horse_access_grants').first('n')).toBe(0);
 await db.exec("INSERT INTO competitions(id,name_native,discipline,event_date,venue,season) VALUES(33,'Synthetic','racing','2026-04-05','Test',1405);INSERT INTO competition_results(id,competition_id,horse_id,placement) VALUES(44,33,101,2)");
 const dispute={request_type:'other',horse_id:101,summary:'Check placement against the signed sheet',evidence:{kind:'competition_result_dispute',event_id:33,result_id:44,version:1},idempotency_key:'result-44-check'};
 expect((await call(owner,'change-requests',{...dispute,horse_id:102})).status).toBe(409);
 const filedResult=await call(admin,'change-requests',dispute);
 expect(filedResult.status).toBe(201);
 const record=await filedResult.json() as {request:{id:string}};
 const disputePath=`admin/change-requests/${record.request.id}/review`;
 expect((await call(admin,disputePath,decision)).status).toBe(403);
 expect(await (await call(admin,'change-requests',dispute)).json()).toMatchObject({idempotent_replay:true});
 await db.exec('UPDATE competition_results SET row_version=2 WHERE id=44');
 expect((await call(await makeSession(db,'independent'),disputePath,decision)).status).toBe(409);
 expect(await db.prepare('SELECT placement FROM competition_results WHERE id=44').first('placement')).toBe(2);
 const actions=async(session:typeof owner,id:number)=>{
  const response=await call(session,`horses/${id}/actions`);expect(response.status).toBe(200);
  return await response.json() as {actions:string[];grants:{id:string}[]};
 };
 expect((await actions(owner,101)).actions.length).toBe(0);
 expect((await call(admin,'admin/claims/sample/review',{decision:'approved',note:'Independent synthetic review'})).status).toBe(200);
 const grant=await actions(owner,101);
 expect(grant.actions.length>0).toBe(true);
 expect((await actions(other,101)).actions.length).toBe(0);
 expect((await actions(owner,102)).actions.length).toBe(0);
 const path=`admin/grants/${grant.grants[0].id}/revoke`;
 expect((await call(other,path,{reason:'Unauthorized request'})).status).toBe(403);
 expect((await call(admin,path,{reason:'Mandate ended'})).status).toBe(200);
 expect((await actions(owner,101)).actions.length).toBe(0);
 expect(await (await call(owner,'grants/mine')).json()).toMatchObject({grants:[]});
});
