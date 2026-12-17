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
