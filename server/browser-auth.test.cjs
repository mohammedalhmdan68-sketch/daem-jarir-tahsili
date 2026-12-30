'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {factory,readCookie,cookie}=require('./browser-auth.cjs');
const base='https://ep-test.neonauth.neon.tech/neondb/auth',host='review.example.test';
const env={VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'review/tahsili-foundation-20261230',VERCEL_URL:host,NEON_AUTH_BASE_URL:base,NEON_AUTH_JWKS_URL:base+'/.well-known/jwks.json',TAHSILI_AUTH_AUDIENCE:new URL(base).origin};
const pair='__Secure-neon-auth.session_token=test-session-token-1234567890.signature';const token=Buffer.from(pair).toString('base64url'),account={id:'test',school_id:'school',role:'student'};
const calls=[];
const fetcher=async(url,opt)=>{calls.push([url,opt]);return {ok:true,headers:{getSetCookie:()=>[pair+'; HttpOnly; Secure']},json:async()=>url.endsWith('/sign-in/email')?{token}:url.endsWith('/token')?{token:'signed.jwt.test'}:{success:true}};};
async function run({method='POST',body={action:'login',email:'tahsili-qa-123@example.invalid',password:'syntheticpassword'},headers={},overrides={},guard=async()=>account,claimReset=async()=>true}={}){
 const h={};const res={setHeader:(k,v)=>h[k]=v,end:s=>res.body=JSON.parse(s)};
 await factory({env:{...env,...overrides},fetcher,claimReset,loadGuard:async()=>guard})({method,body,headers:{host,origin:'https://'+host,'content-type':'application/json',...headers}},res);
 return {status:res.statusCode,body:res.body,h};
}
test('login creates secure session cookie; role comes from guard',async()=>{const r=await run();assert.equal(r.status,200);assert.deepEqual(r.body,{account});assert.match(r.h['Set-Cookie'],/Secure; HttpOnly; SameSite=Strict/);assert.ok(!JSON.stringify(r.body).includes(token));assert.equal(calls[0][1].headers.Origin,'https://'+host);assert.equal(calls[1][1].headers.Cookie,pair);assert.ok(!calls[1][1].headers.Authorization);});
test('production denied',async()=>assert.equal((await run({overrides:{VERCEL_ENV:'production'}})).status,404));
test('other preview branch denied',async()=>assert.equal((await run({overrides:{VERCEL_GIT_COMMIT_REF:'other'}})).status,404));
test('foreign origin denied',async()=>assert.equal((await run({headers:{origin:'https://foreign.test'}})).status,403));
test('untrusted host denied',async()=>assert.equal((await run({headers:{host:'foreign.test',origin:'https://foreign.test'}})).status,403));
test('normal email requires approved identity',async()=>assert.equal((await run({body:{action:'login',email:'real@example.com',password:'secret123'},guard:async()=>null})).status,401));
test('unapproved identity denied and cookie cleared',async()=>{const r=await run({guard:async()=>null});assert.equal(r.status,401);assert.match(r.h['Set-Cookie'],/Max-Age=0/);});
test('GET without cookie denied',async()=>assert.equal((await run({method:'GET'})).status,401));
test('GET with cookie checks current provider and local account',async()=>assert.equal((await run({method:'GET',headers:{cookie:cookie(token).split(';')[0]}})).status,200));
test('logout clears cookie and calls provider',async()=>{const r=await run({body:{action:'logout'},headers:{cookie:cookie(token).split(';')[0]}});assert.equal(r.status,200);assert.match(r.h['Set-Cookie'],/Max-Age=0/);assert.ok(calls.at(-1)[0].endsWith('/sign-out'));});
test('duplicate cookies refused',()=>assert.equal(readCookie('__Host-tahsili-session='+token+'; __Host-tahsili-session='+token),null));

test('approved recovery calls provider with fixed same-origin callback',async()=>{const r=await run({body:{action:'request_reset',email:'owner@example.com'}});assert.equal(r.status,200);assert.equal(calls.at(-1)[0],base+'/request-password-reset');assert.deepEqual(JSON.parse(calls.at(-1)[1].body),{email:'owner@example.com',redirectTo:'https://'+host+'/portal.html'});});
test('unapproved or limited recovery gives same response without sending',async()=>{const n=calls.length;const r=await run({body:{action:'request_reset',email:'unknown@example.com'},claimReset:async()=>false});assert.deepEqual(r.body,{requested:true});assert.equal(calls.length,n);});
test('reset validates token and password',async()=>{assert.equal((await run({body:{action:'reset_password',token:'bad',password:'short'}})).status,400);});
test('reset passes token and new password only to provider',async()=>{const r=await run({body:{action:'reset_password',token:'reset-token-123456789',password:'newlongpassword'}});assert.equal(r.status,200);assert.equal(calls.at(-1)[0],base+'/reset-password');assert.deepEqual(JSON.parse(calls.at(-1)[1].body),{token:'reset-token-123456789',newPassword:'newlongpassword'});assert.match(r.h['Set-Cookie'],/Max-Age=0/);});
test('enabled production accepts approved actor only on canonical host',async()=>{const production={VERCEL_ENV:'production',VERCEL_GIT_COMMIT_REF:'main',TAHSILI_ENABLE_PRODUCTION:'true',TAHSILI_PRODUCTION_HOST:'daem-jarir-tahsili.vercel.app'};const headers={host:production.TAHSILI_PRODUCTION_HOST,origin:'https://'+production.TAHSILI_PRODUCTION_HOST};assert.equal((await run({overrides:production,headers})).status,200);assert.equal((await run({overrides:production,headers,guard:async()=>null})).status,401);assert.equal((await run({overrides:production})).status,403);assert.equal((await run({overrides:production,method:'GET'})).status,403);});
