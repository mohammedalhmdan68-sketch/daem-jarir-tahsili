'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {factory,validate}=require('./learning.cjs');
const id='5b525226-87b1-4ef8-a100-000000000002',host='review.example.test',base='https://ep-test.neonauth.neon.tech/neondb/auth';
const env={VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'review/tahsili-foundation-20261230',VERCEL_URL:host,NEON_AUTH_BASE_URL:base,NEON_AUTH_JWKS_URL:base+'/.well-known/jwks.json',TAHSILI_AUTH_AUDIENCE:new URL(base).origin};
const pair='__Secure-neon-auth.session_token=test-session-token-1234567890.signature',cookie='__Host-tahsili-session='+Buffer.from(pair).toString('base64url');
const payload={action:'staff_provision',name:'معلم تجريبي',email:'qa@example.invalid',schoolWide:false};
async function invoke({role='admin',body=payload,prepare={state:'new'},signup={user:{id:'provider-id',email:'qa@example.invalid'}},reset=true}={}){
 const calls=[],db=[],headers={};const res={setHeader:(k,v)=>headers[k]=v,end:s=>res.body=JSON.parse(s)};
 const fetcher=async(url,o)=>{const path=url.slice(base.length);calls.push({path,body:o.body?JSON.parse(o.body):null});if(path==='/token')return {ok:true,json:async()=>({token:'signed.jwt.test'})};if(path==='/sign-up/email')return {ok:!!signup,json:async()=>signup};if(path==='/request-password-reset')return {ok:reset,json:async()=>({status:true})};throw Error(path);};
 await factory({env,fetcher,loadGuard:async()=>async()=>({id,role}),loadLearning:async()=>async(a,action,p)=>{db.push({a,action,p});return action==='staff_provision_prepare'?prepare:{created:true};}})({method:'POST',body,headers:{host,origin:'https://'+host,'content-type':'application/json',cookie}},res);
 return {status:res.statusCode,result:res.body,calls,db,headers};
}
test('only admin may provision staff',async()=>{for(const role of ['teacher','deputy','student']){const r=await invoke({role});assert.equal(r.status,403);assert.equal(r.db.length,0);assert.ok(!r.calls.some(x=>x.path==='/sign-up/email'));}});
test('reject forged providerSubject, role, and scope',()=>{for(const body of [{...payload,providerSubject:'fake'},{...payload,role:'admin'},{...payload,schoolWide:'true'},{...payload,email:'x'}])assert.equal(validate(body),null);});
test('direct teacher creation verifies provider response and requests reset without exposing password',async()=>{const r=await invoke();assert.equal(r.status,200);assert.deepEqual(r.result,{created:true,activationRequested:true});assert.equal(r.db[1].p.providerSubject,'provider-id');assert.equal(r.db[1].p.schoolWide,false);assert.ok(r.calls[1].body.password.length>=32);assert.ok(!JSON.stringify(r.result).includes(r.calls[1].body.password));assert.equal(r.calls[2].path,'/request-password-reset');});
test('principal uses same teacher permissions and schoolwide scope',async()=>{const r=await invoke({body:{...payload,schoolWide:true,jobTitle:'مدير المدرسة'}});assert.equal(r.status,200);assert.equal(r.db[1].p.schoolWide,true);assert.equal(r.db[1].p.jobTitle,'مدير المدرسة');});
test('verified existing identity bypasses signup and unverified identity is rejected',async()=>{const r=await invoke({prepare:{state:'verified'}});assert.equal(r.status,200);assert.equal(r.calls.some(x=>x.path==='/sign-up/email'),false);assert.equal(r.db[1].p.providerSubject,undefined);const u=await invoke({prepare:{error:'identity_unverified'}});assert.equal(u.status,409);assert.equal(u.db.length,1);});
test('provider failure or mismatched email does not approve account',async()=>{for(const signup of [null,{user:{id:'fake',email:'different@example.invalid'}}]){const r=await invoke({signup});assert.equal(r.status,409);assert.equal(r.db.length,1);}});
test('reset delivery service failure does not falsely say sent or duplicate account',async()=>{const r=await invoke({reset:false});assert.equal(r.status,200);assert.deepEqual(r.result,{created:true,activationRequested:false});assert.equal(r.db.length,2);});
