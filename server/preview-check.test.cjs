'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {handlerFactory}=require('./preview-check.cjs');
const base='https://example.neonauth.c-3.eu-west-2.aws.neon.tech/neondb/auth';
const env={VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'review/tahsili-foundation-20261230',NEON_AUTH_BASE_URL:base,NEON_AUTH_JWKS_URL:base+'/.well-known/jwks.json',TAHSILI_AUTH_AUDIENCE:new URL(base).origin,TAHSILI_RUNTIME_DATABASE_URL:'postgresql://tahsili_runtime:fake@ep-example-pooler.eu-west-2.aws.neon.tech/neondb?sslmode=require'};
const openSql=async()=>async strings=>{
  if(strings[0].includes('current_user'))return [{expected_role:true,lookup_granted:true,tables_restricted:true,non_admin:true}];
  if(strings[0].includes('lookup_active_account'))return [{matches:0}];
  throw Object.assign(new Error('denied'),{code:'42501'});
};
const fetcher=async()=>({ok:true,json:async()=>({keys:[{kty:'OKP',crv:'Ed25519',kid:'test',x:'mock'}]})});
async function call(h,method='GET'){const r={setHeader(){},end(body){this.body=JSON.parse(body)}};await h({method},r);return r;}
test('preview diagnostic fails closed in production and other branches',async()=>{
 for(const change of [{VERCEL_ENV:'production'},{VERCEL_GIT_COMMIT_REF:'main'}])assert.equal((await call(handlerFactory({env:{...env,...change},openSql,fetcher}))).statusCode,404);
});
test('preview diagnostic returns only status booleans',async()=>{
 const r=await call(handlerFactory({env,openSql,fetcher}));assert.equal(r.statusCode,200);assert.deepEqual(r.body,{checks:{connected:true,restricted:true,unknownAccountDenied:true,jwks:true}});
});
test('preview check reports failures without secret or error details',async()=>{
 const r=await call(handlerFactory({env,openSql:async()=>{throw Error('secret')},fetcher:async()=>({ok:false})}));assert.equal(r.statusCode,503);assert.equal(JSON.stringify(r.body).includes('secret'),false);
});
test('preview rejects non-GET',async()=>assert.equal((await call(handlerFactory({env,openSql,fetcher}),'POST')).statusCode,405));
test('preview does not accept a direct table grant',async()=>{
 const sql=async()=>async strings=>strings[0].includes('current_user')?[{expected_role:true,lookup_granted:true,tables_restricted:true,non_admin:true}]:strings[0].includes('lookup_active_account')?[{matches:0}]:[];
 const r=await call(handlerFactory({env,openSql:sql,fetcher}));assert.equal(r.statusCode,503);assert.equal(r.body.checks.restricted,false);
});
