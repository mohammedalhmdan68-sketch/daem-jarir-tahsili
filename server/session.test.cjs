'use strict';
const test=require('node:test');const assert=require('node:assert/strict');
const {createVerifier,parseConfig}=require('./session-verifier.cjs');
const {buildSessionHandler}=require('./session-handler.cjs');
const env={NEON_AUTH_BASE_URL:'https://ep-fake.neonauth.eu-west-2.aws.neon.tech/neondb/auth',NEON_AUTH_JWKS_URL:'https://ep-fake.neonauth.eu-west-2.aws.neon.tech/neondb/auth/.well-known/jwks.json',TAHSILI_AUTH_AUDIENCE:'https://ep-fake.neonauth.eu-west-2.aws.neon.tech'};
const token='a.b.c';
function mockJose(payload={sub:'test-subject'},failure=false){
 return {createRemoteJWKSet:url=>{assert.equal(url.href,env.NEON_AUTH_JWKS_URL);return 'keys';},
 jwtVerify:async(t,keys,opts)=>{assert.equal(t,token);assert.equal(keys,'keys');assert.equal(opts.issuer,new URL(env.NEON_AUTH_BASE_URL).origin);assert.equal(opts.audience,env.TAHSILI_AUTH_AUDIENCE);assert.deepEqual(opts.algorithms,['EdDSA']);assert.deepEqual(opts.requiredClaims,['sub','iss','aud','exp','iat']);if(failure)throw Error('invalid');return {payload};}};
}
test('provider config requires the same HTTPS Neon origin and fixed key path',()=>assert.equal(parseConfig(env).audience,new URL(env.NEON_AUTH_BASE_URL).origin));
for(const [name,change] of [['foreign key host',{NEON_AUTH_JWKS_URL:'https://evil.invalid/jwks'}],['legacy JWKS path',{NEON_AUTH_JWKS_URL:env.NEON_AUTH_BASE_URL+'/jwks'}],['wrong audience',{TAHSILI_AUTH_AUDIENCE:'https://another.invalid'}],['wrong path',{NEON_AUTH_JWKS_URL:env.NEON_AUTH_JWKS_URL+'/other'}],['no audience',{TAHSILI_AUTH_AUDIENCE:''}],['insecure',{NEON_AUTH_BASE_URL:env.NEON_AUTH_BASE_URL.replace('https','http')}]]){
 test('rejects '+name,()=>assert.throws(()=>parseConfig({...env,...change})));
}
test('verified subject returned',async()=>assert.deepEqual(await createVerifier({env,jose:mockJose()})(token),{subject:'test-subject',verified:true}));
test('unverified signature rejected',async()=>assert.equal(await createVerifier({env,jose:mockJose({},true)})(token),null));
test('missing subject rejected',async()=>assert.equal(await createVerifier({env,jose:mockJose({})})(token),null));
test('malformed token rejected before verification',async()=>assert.equal(await createVerifier({env,jose:mockJose()})('fake'),null));
async function invoke(method,header,loadGuard){
 const headers={};const res={setHeader:(k,v)=>headers[k]=v,end:s=>res.body=JSON.parse(s)};
 await buildSessionHandler({loadGuard})({method,headers:{authorization:header},body:{role:'admin'}},res);
 return {status:res.statusCode,body:res.body,headers};
}
const ok=async()=>async()=>({id:'test-id',school_id:'school',role:'student',secret:'never'});
test('valid request returns server role only',async()=>{const r=await invoke('GET','Bearer '+token,ok);assert.equal(r.status,200);assert.deepEqual(r.body,{account:{id:'test-id',school_id:'school',role:'student'}});assert.equal(r.headers['Cache-Control'],'no-store, private');});
test('no token never loads guard',async()=>assert.equal((await invoke('GET',undefined,()=>{throw Error('not allowed')})).status,401));
test('malformed bearer rejected',async()=>assert.equal((await invoke('GET','Basic '+token,ok)).status,401));
test('method denied',async()=>assert.equal((await invoke('POST','Bearer '+token,ok)).status,405));
test('unauthorized session denied',async()=>assert.equal((await invoke('GET','Bearer '+token,async()=>async()=>null)).status,401));
test('configuration failure not leaked',async()=>assert.deepEqual((await invoke('GET','Bearer '+token,()=>{throw Error('private configuration')})).body,{error:'service_unavailable'}));
