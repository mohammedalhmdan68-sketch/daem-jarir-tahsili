'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {validateRuntimeUrl,createAccountRepository,openRuntimeRepository}=require('./database.cjs');
const valid='postgresql://tahsili_runtime:fake-test-only@ep-example-pooler.eu-west-2.aws.neon.tech/neondb?sslmode=require';
test('accepts expected role and TLS',()=>assert.equal(validateRuntimeUrl(valid),valid));
for(const [name,input] of [
 ['missing',undefined],['owner',valid.replace('tahsili_runtime','neondb_owner')],
 ['wrong host',valid.replace('aws.neon.tech','example.org')],['database',valid.replace('/neondb','/other')],
 ['unsecured',valid.replace('sslmode=require','sslmode=disable')],['no TLS',valid.split('?')[0]],
 ['no password',valid.replace(':fake-test-only','')],['wrong protocol',valid.replace('postgresql:','https:')]]) {
 test('rejects '+name,()=>assert.throws(()=>validateRuntimeUrl(input),/unavailable/));
}
test('owner connection env cannot substitute for runtime',async()=>assert.rejects(()=>openRuntimeRepository({DATABASE_URL:valid}),/unavailable/));
test('uses parameter binding for untrusted subject',async()=>{
 const subject="x' OR '1'='1";
 const repo=createAccountRepository(async(strings,value)=>{
   assert.equal(value,subject);assert.equal(strings.join('').includes(subject),false);
   return [{id:'a',auth_subject:subject}];
 });
 assert.equal((await repo.findAccountBySubject(subject)).id,'a');
});
test('invalid subject does not query',async()=>assert.equal(await createAccountRepository(()=>{throw Error('must not query')}).findAccountBySubject(''),null));
test('missing account',async()=>assert.equal(await createAccountRepository(async()=>[]).findAccountBySubject('a'),null));
test('duplicate rows denied',async()=>assert.equal(await createAccountRepository(async()=>[{auth_subject:'a'},{auth_subject:'a'}]).findAccountBySubject('a'),null));
test('unexpected subject denied',async()=>assert.equal(await createAccountRepository(async()=>[{auth_subject:'b'}]).findAccountBySubject('a'),null));
