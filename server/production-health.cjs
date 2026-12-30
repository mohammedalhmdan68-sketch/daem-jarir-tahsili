'use strict';
const {checkDatabase,checkJwks}=require('./preview-check.cjs');
const {validateRuntimeUrl}=require('./database.cjs');
function factory({env=process.env,openSql=async url=>(await import('@neondatabase/serverless')).neon(url),fetcher=fetch,now=Date.now}={}){
 let pending,expires=0;return async(req,res)=>{
 const send=(status,body)=>{res.statusCode=status;res.setHeader('Content-Type','application/json');res.setHeader('Cache-Control','no-store');res.end(JSON.stringify(body));};
 if(env.VERCEL_ENV!=='production'||env.VERCEL_GIT_COMMIT_REF!=='main'||!env.TAHSILI_PRODUCTION_HOST||req.headers?.host!==env.TAHSILI_PRODUCTION_HOST)return send(404,{error:'not_found'});
 if(req.method!=='GET')return send(405,{error:'method_not_allowed'});
 if(!pending||now()>=expires){expires=now()+30000;pending=(async()=>{
 const db=await checkDatabase(env,openSql);if(!Object.values(db).every(Boolean)||!await checkJwks(env,fetcher))return false;
 const sql=await openSql(validateRuntimeUrl(env.TAHSILI_RUNTIME_DATABASE_URL));
 const rows=await sql`SELECT (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='tahsili' AND c.relkind='r' AND c.relrowsecurity)=10
 AND has_function_privilege(current_user,'tahsili.learning_action(uuid,text,jsonb)','EXECUTE') AND has_function_privilege(current_user,'tahsili.staff_action(uuid,text,jsonb)','EXECUTE')
 AND has_function_privilege(current_user,'tahsili.account_action(uuid,text,jsonb)','EXECUTE') AND has_function_privilege(current_user,'tahsili.claim_password_reset(text)','EXECUTE')
 AND NOT has_function_privilege('public','tahsili.learning_action(uuid,text,jsonb)','EXECUTE')
 AND NOT has_function_privilege('public','tahsili.staff_action(uuid,text,jsonb)','EXECUTE')
 AND NOT has_function_privilege('public','tahsili.account_action(uuid,text,jsonb)','EXECUTE')
 AND NOT has_function_privilege('public','tahsili.claim_password_reset(text)','EXECUTE') AND has_function_privilege(current_user,'tahsili.student_code_action(uuid,text,jsonb)','EXECUTE') AND has_function_privilege(current_user,'tahsili.student_session_action(text,text,text)','EXECUTE') AND NOT has_function_privilege('public','tahsili.student_code_action(uuid,text,jsonb)','EXECUTE') AND NOT has_function_privilege('public','tahsili.student_session_action(text,text,text)','EXECUTE') AS ready`;
 return rows[0]?.ready===true;
 })().catch(()=>false);}
 const ready=await pending;return send(ready?200:503,{ready});
 };}
module.exports={factory};
