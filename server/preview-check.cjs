'use strict';
const {validateRuntimeUrl}=require('./database.cjs');
const {parseConfig}=require('./session-verifier.cjs');
const REVIEW='review/tahsili-foundation-20261230';
const allowed=env=>env.VERCEL_ENV==='preview'&&env.VERCEL_GIT_COMMIT_REF===REVIEW;
async function checkDatabase(env,openSql){
  const sql=await openSql(validateRuntimeUrl(env.TAHSILI_RUNTIME_DATABASE_URL));
  const r=await sql`SELECT current_user='tahsili_runtime' AS expected_role,
    has_function_privilege(current_user,'tahsili.lookup_active_account(text)','EXECUTE') AS lookup_granted,
    NOT EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname='tahsili' AND c.relkind='r'
      AND has_table_privilege(current_user,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')) AS tables_restricted,
    EXISTS(SELECT 1 FROM pg_roles WHERE rolname=current_user AND NOT (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls)) AS non_admin`;
  const v=r[0];
  const lookup=await sql`SELECT count(*)::int AS matches FROM tahsili.lookup_active_account('tahsili-preview-nonexistent-subject')`;
  let denied=false;
  try{await sql`SELECT 1 FROM tahsili.accounts LIMIT 0`;}catch(e){denied=e?.code==='42501';}
  return {connected:v?.expected_role===true,restricted:v?.lookup_granted===true&&v?.tables_restricted===true&&v?.non_admin===true&&denied,unknownAccountDenied:lookup[0]?.matches===0};
}
async function checkJwks(env,fetcher){
  const cfg=parseConfig(env);
  const res=await fetcher(cfg.jwks,{signal:AbortSignal.timeout(5000),redirect:'error',cache:'no-store'});
  if(!res.ok)return false;
  const data=await res.json();
  return Array.isArray(data.keys)&&data.keys.some(k=>k.kty==='OKP'&&k.crv==='Ed25519'&&typeof k.x==='string'&&typeof k.kid==='string'&&!k.d);
}
function handlerFactory({env=process.env,openSql=async url=>(await import('@neondatabase/serverless')).neon(url),fetcher=fetch,now=Date.now}={}){
  let pending,expires=0;
  return async(req,res)=>{
    res.setHeader('Content-Type','application/json; charset=utf-8');
    res.setHeader('Cache-Control','no-store');
    res.setHeader('X-Content-Type-Options','nosniff');
    const send=(status,body)=>{res.statusCode=status;res.end(JSON.stringify(body));};
    if(!allowed(env))return send(404,{error:'not_found'});
    if(req.method!=='GET')return send(405,{error:'method_not_allowed'});
    if(!pending||now()>=expires){
      expires=now()+120000;
      pending=Promise.all([
        checkDatabase(env,openSql).catch(()=>({connected:false,restricted:false,unknownAccountDenied:false})),
        checkJwks(env,fetcher).catch(()=>false)
      ]).then(([db,jwks])=>({...db,jwks}));
    }
    const checks=await pending;
    return send(Object.values(checks).every(Boolean)?200:503,{checks});
  };
}
module.exports={handlerFactory,checkDatabase,checkJwks,allowed};
