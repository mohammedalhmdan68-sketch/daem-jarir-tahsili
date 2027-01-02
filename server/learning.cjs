'use strict';
const {allowed}=require('./release-policy.cjs');
const {readCookie,sameOrigin,provider}=require('./browser-auth.cjs');
const {createVerifier}=require('./session-verifier.cjs');
const {openRuntimeRepository,validateRuntimeUrl}=require('./database.cjs');
const {createAccessGuard}=require('./access.cjs');
const {isStudentToken,studentSession}=require('./student-code.cjs');
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PROVISION_URL='https://console.neon.tech/api/v2/projects/soft-forest-63644728/branches/br-young-rice-bjhjy5kd/auth/users';
async function createStaffIdentity(env,fetcher,payload){
 const key=env.TAHSILI_NEON_PROVISION_KEY;
 if(env.VERCEL_ENV!=='production'||typeof key!=='string'||!/^napi_[A-Za-z0-9_-]+$/.test(key))return null;
 const r=await fetcher(PROVISION_URL,{method:'POST',headers:{Authorization:'Bearer '+key,Accept:'application/json','Content-Type':'application/json'},body:JSON.stringify({email:payload.email,name:payload.name}),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000)});
 if(!r.ok)return null;
 const result=await r.json();
 // The management endpoint returns the ID. SQL independently checks that the ID belongs to the exact submitted email.
 return typeof result?.id==='string'&&result.id.length>0&&result.id.length<=512?result.id:null;
}
const subjects=new Set(['math','physics','chemistry','biology','ecology']);
const bankCourses=new Map([['الأحياء 1',['biology',1]],['الأحياء 2-1',['biology',2]],['الأحياء 2-2',['biology',2]],['علم البيئة',['ecology',1]]]);
const studyActions=new Set(['study_summary','study_mistakes','study_rules']);
const studentActions=new Set(['status','start','attempt','answer','finish','result','practice_feedback',...studyActions]);
const staffActions=new Set(['staff_report','diagnostic_preview','staff_directory','staff_student','staff_create_class','staff_assign']);
const accountActions=new Set(['account_staff_list','account_approve','account_status','account_teacher_assign','staff_provision']);
const codeActions=new Set(['student_create','student_rotate','student_batch_create','student_code_view','student_codes_view_class']);
const bankActions=new Set(['bank_list','bank_create','bank_edit','bank_review','bank_coverage']);
const contentActions=new Set(['student_rename',...bankActions]);
const isStaff=role=>['admin','deputy','teacher'].includes(role);
function canAct(role,action,payload={}){
 if(accountActions.has(action)){if(['staff_provision','account_staff_list','account_teacher_assign'].includes(action))return role==='admin';if(action==='account_approve')return role==='admin'||(isStaff(role)&&payload.role==='student');return isStaff(role);}
 if(codeActions.has(action)||staffActions.has(action)||contentActions.has(action))return isStaff(role);
 return studentActions.has(action)&&role==='student';
}
function validate(body){
 if(typeof body==='string'){if(body.length>65000)return null;try{body=JSON.parse(body);}catch{return null;}}
 if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(k=>!['action','kind','subject','attemptId','position','choice','studentId','classId','offset','query','grade','course','code','year','role','name','names','email','targetId','status','jobTitle','schoolWide','skill','prompt','options','correct','explanation','meta','questionId','state'].includes(k)))return null;
 const action=body.action; if(Object.hasOwn(body,'course')&&action!=='bank_list')return null; if(!studentActions.has(action)&&!staffActions.has(action)&&!accountActions.has(action)&&!codeActions.has(action)&&!contentActions.has(action))return null;
 if(!accountActions.has(action)&&!codeActions.has(action)&&action!=='student_rename'&&['role','name','email','targetId','status'].some(k=>Object.hasOwn(body,k)))return null;
 const payload={};
 if(action==='diagnostic_preview')return Object.keys(body).length===1?{action,payload:{}}:null;
 if(studyActions.has(action)){if(Object.keys(body).some(k=>!['action','offset'].includes(k))||body.offset!==undefined&&(!Number.isInteger(body.offset)||body.offset<0||body.offset>99999)||action==='study_summary'&&body.offset!==undefined)return null;return {action,payload:{...(body.offset!==undefined?{offset:body.offset}:{})}};}
 if(contentActions.has(action)){
  const validText=(v,max)=>typeof v==='string'&&v.trim().length>0&&v.trim().length<=max;
  const keys=(allowed)=>Object.keys(body).every(k=>allowed.includes(k));
  if(action==='student_rename'){if(!keys(['action','studentId','name'])||typeof body.studentId!=='string'||!UUID.test(body.studentId)||!validText(body.name,120))return null;return {action,payload:{studentId:body.studentId,name:body.name.trim()}};}
  if(action==='bank_coverage')return keys(['action'])?{action,payload:{}}:null;
  if(action==='bank_list'){const course=body.course===undefined?null:bankCourses.get(body.course);if(body.course!==undefined&&(!course||body.subject!==course[0]||(body.grade!==undefined&&body.grade!==course[1])))return null;if(!keys(['action','subject','grade','course','state','query','offset'])||body.subject!==undefined&&!subjects.has(body.subject)||body.grade!==undefined&&![1,2,3].includes(body.grade)||body.state!==undefined&&!['draft','approved','retired'].includes(body.state)||body.query!==undefined&&(typeof body.query!=='string'||body.query.length>100)||body.offset!==undefined&&(!Number.isInteger(body.offset)||body.offset<0||body.offset>99999))return null;const {action:_,...p}=body;return {action,payload:p};}
  if(action==='bank_review'){if(!keys(['action','questionId','state'])||typeof body.questionId!=='string'||!UUID.test(body.questionId)||!['draft','approved','retired'].includes(body.state))return null;return {action,payload:{questionId:body.questionId,state:body.state}};}
  if(!keys(['action','subject','skill','prompt','options','correct','explanation','meta',...(action==='bank_edit'?['questionId']:[])])||action==='bank_edit'&&(typeof body.questionId!=='string'||!UUID.test(body.questionId))||!subjects.has(body.subject)||!validText(body.skill,150)||!validText(body.prompt,10000)||!validText(body.explanation,10000)||!Array.isArray(body.options)||body.options.length!==4||body.options.some(v=>!validText(v,2000))||new Set(body.options.map(v=>v.trim().toLowerCase())).size!==4||!Number.isInteger(body.correct)||body.correct<1||body.correct>4)return null;
  const m=body.meta;if(!m||typeof m!=='object'||Array.isArray(m)||!['1','2','3'].includes(m.grade)||!['easy','medium','hard'].includes(m.difficulty)||!['understand','apply','analyze','reason'].includes(m.level)||['unit','lesson','subskill','source'].some(k=>!validText(m[k],300))||Object.entries(m).some(([k,v])=>!['grade','unit','lesson','subskill','difficulty','level','source','hint','mental','creative','mistake','diagram'].includes(k)||typeof v!=='string'||v.length>(k==='diagram'?40000:['hint','mental','creative','mistake'].includes(k)?4000:300))||m.diagram&&!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(m.diagram))return null;
  return {action,payload:{subject:body.subject,skill:body.skill.trim(),prompt:body.prompt.trim(),options:body.options.map(v=>v.trim()),correct:body.correct,explanation:body.explanation.trim(),meta:m,...(action==='bank_edit'?{questionId:body.questionId}:{})}};
 }
 if(['skill','prompt','options','correct','explanation','meta','questionId','state'].some(k=>Object.hasOwn(body,k)))return null;
 if(Object.hasOwn(body,'schoolWide')&&action!=='staff_provision')return null;
 if(Object.hasOwn(body,'jobTitle')&&((action!=='staff_provision'&&(action!=='account_approve'||body.role!=='teacher'))||typeof body.jobTitle!=='string'||body.jobTitle.trim().length>100))return null;
 if(Object.hasOwn(body,'jobTitle')&&body.jobTitle.trim())payload.jobTitle=body.jobTitle.trim();
 if(action==='student_batch_create'){if(!Array.isArray(body.names)||body.names.length<1||body.names.length>40||body.names.some(n=>typeof n!=='string'||!n.trim()||n.trim().length>120)||typeof body.classId!=='string'||!UUID.test(body.classId))return null;Object.assign(payload,{names:body.names.map(n=>n.trim()),classId:body.classId});}
 if(action!=='student_batch_create'&&Object.hasOwn(body,'names'))return null;

 if(action==='student_create'){if(typeof body.name!=='string'||!body.name.trim()||body.name.trim().length>120||typeof body.classId!=='string'||!UUID.test(body.classId))return null;Object.assign(payload,{name:body.name.trim(),classId:body.classId});}
 if(action==='student_codes_view_class'){if(typeof body.classId!=='string'||!UUID.test(body.classId))return null;payload.classId=body.classId;}
 if(action==='student_rotate'||action==='student_code_view'){if(typeof body.studentId!=='string'||!UUID.test(body.studentId))return null;payload.studentId=body.studentId;}

 if(action==='start'){if(!['diagnostic','practice','mock'].includes(body.kind))return null;payload.kind=body.kind;if(body.kind==='practice'){if(!subjects.has(body.subject))return null;payload.subject=body.subject;}}
 if(['attempt','answer','finish','result','practice_feedback'].includes(action)){if(typeof body.attemptId!=='string'||!UUID.test(body.attemptId))return null;payload.attemptId=body.attemptId;}
 if(action==='practice_feedback'){if(!Number.isInteger(body.position)||body.position<1||body.position>60)return null;payload.position=body.position;}
 if(action==='answer'){if(!Number.isInteger(body.position)||body.position<1||body.position>60||!Number.isInteger(body.choice)||body.choice<1||body.choice>4)return null;payload.position=body.position;payload.choice=body.choice;}
 if(action==='staff_directory'){if(body.offset!==undefined&&(!Number.isInteger(body.offset)||body.offset<0||body.offset>99999))return null;if(body.query!==undefined&&(typeof body.query!=='string'||body.query.length>100))return null;payload.offset=body.offset??0;payload.query=body.query??'';if(body.classId!==undefined){if(typeof body.classId!=='string'||!UUID.test(body.classId))return null;payload.classId=body.classId;}}
 if(action==='staff_student'||action==='staff_assign'){if(typeof body.studentId!=='string'||!UUID.test(body.studentId))return null;payload.studentId=body.studentId;}
 if(action==='staff_assign'){if(typeof body.classId!=='string'||!UUID.test(body.classId))return null;payload.classId=body.classId;}
 if(action==='staff_create_class'){if(!Number.isInteger(body.grade)||body.grade<1||body.grade>3||typeof body.code!=='string'||!body.code.trim()||body.code.trim().length>40||typeof body.year!=='string'||!/^\d{4}(-\d{4})?$/.test(body.year))return null;Object.assign(payload,{grade:body.grade,code:body.code.trim(),year:body.year});}
 if(action==='staff_provision'){
  if(Object.keys(body).some(k=>!['action','name','email','jobTitle','schoolWide'].includes(k))||typeof body.name!=='string'||!body.name.trim()||body.name.trim().length>120||typeof body.email!=='string'||body.email.trim().length>254||!/^([^\s@]+)@([^\s@]+)\.([^\s@]+)$/.test(body.email.trim())||typeof body.schoolWide!=='boolean')return null;
  Object.assign(payload,{name:body.name.trim(),email:body.email.trim().toLowerCase(),schoolWide:body.schoolWide});
 }
 if(action==='account_approve'){if(!['student','teacher','deputy'].includes(body.role)||typeof body.name!=='string'||!body.name.trim()||body.name.trim().length>120||typeof body.email!=='string'||body.email.length>254||!/^([^\s@]+)@([^\s@]+)\.([^\s@]+)$/.test(body.email))return null;Object.assign(payload,{role:body.role,name:body.name.trim(),email:body.email.toLowerCase()});}
 if(action==='account_status'||action==='account_teacher_assign'){if(typeof body.targetId!=='string'||!UUID.test(body.targetId))return null;payload.targetId=body.targetId;}
 if(action==='account_status'){if(!['active','disabled'].includes(body.status))return null;payload.status=body.status;}
 if(action==='account_teacher_assign'){if(typeof body.classId!=='string'||!UUID.test(body.classId))return null;payload.classId=body.classId;}
 return {action,payload};
}
function createLearningRepository(sql){return async(actor,action,payload)=>{
 const r=action==='diagnostic_preview'?await sql`SELECT tahsili.staff_diagnostic_preview(${actor}::uuid) AS data`:studyActions.has(action)?await sql`SELECT tahsili.study_notebook(${actor}::uuid,${action},${JSON.stringify(payload)}::jsonb) AS data`:bankActions.has(action)?await sql`SELECT tahsili.bank_action(${actor}::uuid,${action},${JSON.stringify(payload)}::jsonb) AS data`:action==='practice_feedback'?await sql`SELECT tahsili.practice_feedback(${actor}::uuid,${JSON.stringify(payload)}::jsonb) AS data`:contentActions.has(action)?await sql`SELECT tahsili.staff_content_action(${actor}::uuid,${action},${JSON.stringify(payload)}::jsonb) AS data`:action==='staff_provision_prepare'||action==='staff_provision_complete'?await sql`SELECT tahsili.staff_provision_action(${actor}::uuid,${action==='staff_provision_prepare'?'prepare':'complete'},${JSON.stringify(payload)}::jsonb) AS data`:codeActions.has(action)?await sql`SELECT tahsili.student_code_action(${actor}::uuid,${action},${JSON.stringify(payload)}::jsonb) AS data`:accountActions.has(action)?await sql`SELECT tahsili.account_action(${actor}::uuid,${action},${JSON.stringify(payload)}::jsonb) AS data`:staffActions.has(action)&&action!=='staff_report'?await sql`SELECT tahsili.staff_action(${actor}::uuid,${action},${JSON.stringify(payload)}::jsonb) AS data`:await sql`SELECT tahsili.learning_action(${actor}::uuid,${action},${JSON.stringify(payload)}::jsonb) AS data`;
 if(r.length!==1||typeof r[0].data!=='object')throw Error('Invalid response');return r[0].data;
};}
function factory({env=process.env,fetcher=fetch,studentAccess=(action,secret)=>studentSession(env,action,secret),loadGuard=async()=>{
 const jose=await import('jose');const repo=await openRuntimeRepository(env);
 return createAccessGuard({verifySession:createVerifier({env,jose}),findAccountBySubject:repo.findAccountBySubject});
},loadLearning=async()=>createLearningRepository((await import('@neondatabase/serverless')).neon(validateRuntimeUrl(env.TAHSILI_RUNTIME_DATABASE_URL)))}={}){
 let guardPromise,learningPromise;
 const guard=()=>guardPromise??=(loadGuard().catch(e=>{guardPromise=undefined;throw e;}));
 const learning=()=>learningPromise??=(loadLearning().catch(e=>{learningPromise=undefined;throw e;}));
 return async(req,res)=>{
  res.setHeader('Content-Type','application/json; charset=utf-8');res.setHeader('Cache-Control','no-store, private');res.setHeader('X-Content-Type-Options','nosniff');
  const send=(status,body)=>{res.statusCode=status;res.end(JSON.stringify(body));};
  if(!allowed(env))return send(404,{error:'not_found'});
  if(req.method!=='POST'){res.setHeader('Allow','POST');return send(405,{error:'method_not_allowed'});}
  if(!sameOrigin(req,env))return send(403,{error:'forbidden'});
  if(!String(req.headers?.['content-type']||'').startsWith('application/json'))return send(415,{error:'unsupported_media_type'});
  const body=validate(req.body);if(!body)return send(400,{error:'invalid_request'});
  const token=readCookie(req.headers?.cookie);if(!token)return send(401,{error:'unauthorized'});
  try{
   const jwt=isStudentToken(token)?null:await provider(env,fetcher)('/token',{token});const actor=isStudentToken(token)?await studentAccess('resolve',token.slice(2)):jwt?.token?await(await guard())(jwt.token):null;
   if(!actor||!UUID.test(actor.id))return send(401,{error:'unauthorized'});
   if(body.action==='staff_provision'&&actor.role!=='admin')return send(403,{error:'forbidden'});
   if(!canAct(actor.role,body.action,body.payload))return send(403,{error:'forbidden'});
   const run=await learning();
   let result;
   if(body.action==='staff_provision'){
    const pre=await run(actor.id,'staff_provision_prepare',body.payload);
    if(pre.error)result=pre;
    else if(pre.state==='new'||pre.state==='verified'){
     const call=provider(env,fetcher);let providerSubject;
     if(pre.state==='new'){
      providerSubject=await createStaffIdentity(env,fetcher,body.payload);
      if(!providerSubject)return send(409,{error:'provision_failed'});
     }
     result=await run(actor.id,'staff_provision_complete',{...body.payload,...(providerSubject?{providerSubject}:{})});
     if(result.created){let activationRequested=false;try{activationRequested=!!(await call('/request-password-reset',{method:'POST',body:{email:body.payload.email,redirectTo:'https://'+req.headers.host+'/portal.html'}}));}catch{}result={created:true,activationRequested};}
    }else result={error:'provision_failed'};
   }else result=await run(actor.id,body.action,body.payload);
   const status=result.error?({forbidden:403,not_found:404,invalid_request:400}[result.error]||409):200;
   return send(status,result);
  }catch{return send(503,{error:'service_unavailable'});}
 };
}
module.exports={factory,validate,createLearningRepository,createStaffIdentity,canAct};


