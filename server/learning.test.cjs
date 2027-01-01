'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {factory,validate,createLearningRepository}=require('./learning.cjs');
const id='5b525226-87b1-4ef8-a100-000000000002',host='review.example.test',base='https://ep-test.neonauth.neon.tech/neondb/auth';
const env={VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'review/tahsili-foundation-20261230',VERCEL_URL:host,NEON_AUTH_BASE_URL:base,NEON_AUTH_JWKS_URL:base+'/.well-known/jwks.json',TAHSILI_AUTH_AUDIENCE:new URL(base).origin};
const pair='__Secure-neon-auth.session_token=test-session-token-1234567890.signature',cookie='__Host-tahsili-session='+Buffer.from(pair).toString('base64url');
let executed;
async function invoke({body={action:'status'},role='student',headers={},method='POST',overrides={},actor=true,result={diagnosticReady:false}}={}){
 executed=undefined;const h={};const res={setHeader:(k,v)=>h[k]=v,end:s=>res.body=JSON.parse(s)};
 await factory({env:{...env,...overrides},fetcher:async()=>({ok:true,json:async()=>({token:'signed.jwt.test'})}),loadGuard:async()=>async()=>actor?{id,role}:null,loadLearning:async()=>async(...args)=>{executed=args;return result;}})({method,body,headers:{host,origin:'https://'+host,'content-type':'application/json',cookie,...headers}},res);
 return {status:res.statusCode,body:res.body,h};
}
test('server-derived actor passed to RPC',async()=>{assert.equal((await invoke()).status,200);assert.deepEqual(executed,[id,'status',{}]);});
test('client cannot send actor id or school id',async()=>{assert.equal((await invoke({body:{action:'status',actorId:id}})).status,400);assert.equal(executed,undefined);});
test('student cannot view staff report',async()=>assert.equal((await invoke({body:{action:'staff_report'}})).status,403));
for(const role of ['teacher','admin','deputy']){test(role+' reports allowed',async()=>assert.equal((await invoke({role,body:{action:'staff_report'}})).status,200));test(role+' cannot take assessment',async()=>assert.equal((await invoke({role,body:{action:'start',kind:'diagnostic'}})).status,403));}
test('disabled account denied',async()=>assert.equal((await invoke({actor:false})).status,401));
test('no cookie denied',async()=>assert.equal((await invoke({headers:{cookie:''}})).status,401));
test('foreign origin denied',async()=>assert.equal((await invoke({headers:{origin:'https://evil.test'}})).status,403));
test('production denied',async()=>assert.equal((await invoke({overrides:{VERCEL_ENV:'production'}})).status,404));
test('other preview denied',async()=>assert.equal((await invoke({overrides:{VERCEL_GIT_COMMIT_REF:'other'}})).status,404));
test('GET denied',async()=>assert.equal((await invoke({method:'GET'})).status,405));
test('empty bank error stays distinct',async()=>assert.equal((await invoke({result:{error:'bank_not_ready'}})).status,409));
test('invalid choice and attempt id rejected',()=>{assert.equal(validate({action:'answer',attemptId:id,position:1,choice:5}),null);assert.equal(validate({action:'answer',attemptId:'invalid',position:1,choice:1}),null);});
test('practice requires valid subject',()=>{assert.equal(validate({action:'start',kind:'practice'}),null);assert.deepEqual(validate({action:'start',kind:'practice',subject:'math'}),{action:'start',payload:{kind:'practice',subject:'math'}});});
test('parameterized DB call',async()=>{const repo=createLearningRepository(async(strings,...args)=>{assert.equal(args[0],id);assert.equal(args[1],'answer');assert.equal(args[2],JSON.stringify({choice:1}));return [{data:{saved:true}}];});assert.deepEqual(await repo(id,'answer',{choice:1}),{saved:true});});
test('staff directory restricted to staff',async()=>{assert.equal((await invoke({body:{action:'staff_directory'}})).status,403);assert.equal((await invoke({role:'teacher',body:{action:'staff_directory'}})).status,200);});
test('staff teacher can assign or create class',async()=>{assert.equal((await invoke({role:'teacher',body:{action:'staff_assign',studentId:id,classId:id}})).status,200);assert.equal((await invoke({role:'teacher',body:{action:'staff_create_class',grade:3,code:'3',year:'2026-2027'}})).status,200);});
test('deputy can assign existing student but not submit other role',async()=>{assert.equal((await invoke({role:'deputy',body:{action:'staff_assign',studentId:id,classId:id}})).status,200);assert.equal(validate({action:'staff_assign',studentId:id,classId:id,role:'admin'}),null);});
test('invalid class and directory values rejected',()=>{assert.equal(validate({action:'staff_create_class',grade:4,code:'3',year:'2026'}),null);assert.equal(validate({action:'staff_directory',offset:-1}),null);assert.equal(validate({action:'staff_student',studentId:'bad'}),null);});
test('staff route uses restricted RPC',async()=>{const repo=createLearningRepository(async(strings,...args)=>{assert.match(strings.join(''),/staff_action/);assert.equal(args[0],id);return [{data:{students:[]}}];});assert.deepEqual(await repo(id,'staff_directory',{}),{students:[]});});
test('portal HTML contains required static targets',()=>{const fs=require('node:fs');const html=fs.readFileSync('portal.html','utf8');const js=fs.readFileSync('portal.js','utf8');for(const m of js.matchAll(/\$\('([^']+)'\)/g)){if(m[1]==='staff-message')continue;assert.ok(html.includes('id="'+m[1]+'"'),m[1]);}});
test('only admin can list education staff',async()=>{assert.equal((await invoke({role:'admin',body:{action:'account_staff_list'}})).status,200);assert.equal((await invoke({role:'deputy',body:{action:'account_staff_list'}})).status,403);});
test('admin role cannot be granted in account approval',()=>assert.equal(validate({action:'account_approve',role:'admin',name:'QA',email:'qa@example.invalid'}),null));
test('deputy may approve school student but not teacher or deputy',async()=>{for(const role of ['teacher','deputy','student'])assert.equal((await invoke({role:'deputy',body:{action:'account_approve',role,name:'QA',email:'qa@example.invalid'}})).status,role==='student'?200:403);});
test('teacher may request student status change; student cannot',async()=>{for(const role of ['teacher','student'])assert.equal((await invoke({role,body:{action:'account_status',targetId:id,status:'disabled'}})).status,role==='teacher'?200:403);});
test('account route uses constrained RPC',async()=>{const repo=createLearningRepository(async(strings,...args)=>{assert.match(strings.join(''),/account_action/);assert.equal(args[0],id);return [{data:{updated:true}}];});assert.deepEqual(await repo(id,'account_status',{}),{updated:true});});
test('ecology is accepted as fifth practice subject',()=>assert.deepEqual(validate({action:'start',kind:'practice',subject:'ecology'}),{action:'start',payload:{kind:'practice',subject:'ecology'}}));
test('production learning retains role enforcement and canonical origin',async()=>{const overrides={VERCEL_ENV:'production',VERCEL_GIT_COMMIT_REF:'main',TAHSILI_ENABLE_PRODUCTION:'true',TAHSILI_PRODUCTION_HOST:'daem-jarir-tahsili.vercel.app'};const headers={host:overrides.TAHSILI_PRODUCTION_HOST,origin:'https://'+overrides.TAHSILI_PRODUCTION_HOST};assert.equal((await invoke({overrides,headers})).status,200);assert.equal((await invoke({overrides,headers,body:{action:'staff_report'}})).status,403);assert.equal((await invoke({overrides})).status,403);});
test('student code creation is scoped to staff',async()=>{for(const role of ['admin','deputy','teacher','student'])assert.equal((await invoke({role,body:{action:'student_create',name:'QA',classId:id}})).status,['admin','deputy','teacher'].includes(role)?200:403);});
test('student code actions validate input',()=>{assert.equal(validate({action:'student_create',name:'',classId:id}),null);assert.equal(validate({action:'student_rotate',studentId:'bad'}),null);assert.deepEqual(validate({action:'student_create',name:' QA ',classId:id}),{action:'student_create',payload:{name:'QA',classId:id}});});
test('student code RPC constrained',async()=>{const repo=createLearningRepository(async(strings,...args)=>{assert.match(strings.join(''),/student_code_action/);assert.equal(args[0],id);return [{data:{studentId:id}}];});assert.deepEqual(await repo(id,'student_create',{}),{studentId:id});});
test('batch roster payload is bounded and trimmed',()=>{assert.deepEqual(validate({action:'student_batch_create',classId:id,names:[' QA ','Test']}),{action:'student_batch_create',payload:{classId:id,names:['QA','Test']}});for(const names of [[],Array(41).fill('QA'),[''],[1],['x'.repeat(121)]])assert.equal(validate({action:'student_batch_create',classId:id,names}),null);});
test('batch creation restricted to authorized staff',async()=>{for(const role of ['admin','deputy','teacher','student'])assert.equal((await invoke({role,body:{action:'student_batch_create',classId:id,names:['QA','QA2']}})).status,['admin','deputy','teacher'].includes(role)?200:403);});
test('class-filtered directory validates UUID and preserves scope parameter',()=>{assert.equal(validate({action:'staff_directory',classId:'bad'}),null);assert.deepEqual(validate({action:'staff_directory',classId:id,offset:0,query:'QA'}),{action:'staff_directory',payload:{classId:id,offset:0,query:'QA'}});});

test('bank list accepts only known course with matching subject and grade',()=>{
 for(const [course,subject,grade] of [['الأحياء 1','biology',1],['الأحياء 2-1','biology',2],['الأحياء 2-2','biology',2],['علم البيئة','ecology',1]]){
 const body={action:'bank_list',subject,grade,course,offset:20,query:'1685',state:'approved'};
 const {action,...payload}=body;assert.deepEqual(validate(body),{action,payload});
 assert.equal(validate({...body,subject:'math'}),null);assert.equal(validate({...body,grade:3}),null);
 }
 assert.equal(validate({action:'bank_list',subject:'biology',course:'invalid'}),null);
 assert.equal(validate({action:'bank_list',course:'الأحياء 2-2'}),null);
 assert.equal(validate({action:'status',course:'الأحياء 2-2'}),null);
 assert.deepEqual(validate({action:'bank_list',subject:'physics',grade:2,offset:0}),{action:'bank_list',payload:{subject:'physics',grade:2,offset:0}});
});
test('bank course pagination remains restricted to staff',async()=>{
 const body={action:'bank_list',subject:'biology',grade:2,course:'الأحياء 2-2',offset:20};
 assert.equal((await invoke({body,role:'student'})).status,403);
 for(const role of ['admin','deputy','teacher']){assert.equal((await invoke({role,body})).status,200);assert.deepEqual(executed,[id,'bank_list',{subject:'biology',grade:2,course:'الأحياء 2-2',offset:20}]);}
});
