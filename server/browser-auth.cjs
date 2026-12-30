'use strict';
const {allowed,allowedHost,providerOrigin}=require('./release-policy.cjs');
const {parseConfig,createVerifier}=require('./session-verifier.cjs');
const {openRuntimeRepository,validateRuntimeUrl}=require('./database.cjs');
const {createAccessGuard}=require('./access.cjs');
const {isStudentToken,freshToken,normalizeCode,studentSession}=require('./student-code.cjs');
const COOKIE='__Host-tahsili-session';
const validToken=t=>typeof t==='string'&&t.length>=20&&t.length<=2048&&/^[A-Za-z0-9._~%+\-=]+$/.test(t);
function readCookie(raw){
  if(typeof raw!=='string'||raw.length>8192)return null;
  const matches=raw.split(';').map(s=>s.trim()).filter(s=>s.startsWith(COOKIE+'='));
  if(matches.length!==1)return null;
  const t=matches[0].slice(COOKIE.length+1);return validToken(t)?t:null;
}
function cookie(token){return COOKIE+'='+(token||'')+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age='+(token?3600:0);}
function sameOrigin(req,env){
  const host=req.headers?.host;
  return allowedHost(host,env)&&req.headers?.origin==='https://'+host;
}
function encodeProviderSession(headers){
  const cookies=headers?.getSetCookie?.()||[];
  const matches=cookies.map(v=>v.split(';')[0]).filter(v=>/^[A-Za-z0-9_.-]{1,100}\.session_token=[A-Za-z0-9._~%+\-=]{20,1800}$/.test(v));
  return matches.length===1?Buffer.from(matches[0],'utf8').toString('base64url'):null;
}
function decodeProviderSession(token){
  if(!validToken(token))return null;
  const pair=Buffer.from(token,'base64url').toString('utf8');
  return /^[A-Za-z0-9_.-]{1,100}\.session_token=[A-Za-z0-9._~%+\-=]{20,1800}$/.test(pair)?pair:null;
}
function provider(env,fetcher){
  parseConfig(env);const base=env.NEON_AUTH_BASE_URL;
  return async (path,{method='GET',token,body}={})=>{
    const headers={Accept:'application/json',Origin:providerOrigin(env)};
    if(token){const pair=decodeProviderSession(token);if(!pair)return null;headers.Cookie=pair;}
    if(body){headers['Content-Type']='application/json';}
    const r=await fetcher(base+path,{method,headers,body:body?JSON.stringify(body):undefined,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(6000)});
    if(!r.ok){if(env.VERCEL_ENV==='preview')console.info('tahsili preview provider',path,r.status);return null;}const json=await r.json();if(path==='/sign-in/email')return {session:encodeProviderSession(r.headers)};return json;
  };
}
const emailValid=e=>typeof e==='string'&&e.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
function factory({env=process.env,fetcher=fetch,studentAccess=(action,secret,token)=>studentSession(env,action,secret,token),claimReset=async email=>{
  const {neon}=await import('@neondatabase/serverless');const sql=neon(validateRuntimeUrl(env.TAHSILI_RUNTIME_DATABASE_URL));
  const rows=await sql`SELECT tahsili.claim_password_reset(${email}) AS allowed`;return rows[0]?.allowed===true;
},loadGuard=async()=>{
  const jose=await import('jose');const repo=await openRuntimeRepository(env);
  return createAccessGuard({verifySession:createVerifier({env,jose}),findAccountBySubject:repo.findAccountBySubject});
}}={}){
  let guardPromise;
  const guard=()=>guardPromise??=(loadGuard().catch(e=>{guardPromise=undefined;throw e;}));
  return async(req,res)=>{
    res.setHeader('Content-Type','application/json; charset=utf-8');res.setHeader('Cache-Control','no-store, private');res.setHeader('X-Content-Type-Options','nosniff');
    const send=(status,body)=>{res.statusCode=status;res.end(JSON.stringify(body));};
    if(!allowed(env))return send(404,{error:'not_found'});
    if(!allowedHost(req.headers?.host,env))return send(403,{error:'forbidden'});
    if(!['GET','POST'].includes(req.method)){res.setHeader('Allow','GET, POST');return send(405,{error:'method_not_allowed'});}
    if(req.method==='POST'&&!sameOrigin(req,env))return send(403,{error:'forbidden'});
    try{
      const call=provider(env,fetcher);
      let token=readCookie(req.headers?.cookie);
      const revoke=async t=>{if(isStudentToken(t))return studentAccess('logout',t.slice(2));if(t)await call('/sign-out',{method:'POST',token:t,body:{}});};
      if(req.method==='POST'){
        if(!String(req.headers?.['content-type']||'').startsWith('application/json'))return send(415,{error:'unsupported_media_type'});
        let body=req.body;if(typeof body==='string'){if(body.length>4096)return send(400,{error:'invalid_request'});try{body=JSON.parse(body);}catch{return send(400,{error:'invalid_request'});}}
        if(body?.action==='logout'){
          res.setHeader('Set-Cookie',cookie(null));
          if(token){const result=isStudentToken(token)?await studentAccess('logout',token.slice(2)):await call('/sign-out',{method:'POST',token,body:{}});if(!result)return send(503,{error:'logout_not_confirmed'});}
          return send(200,{signedOut:true});
        }
        if(body?.action==='student_login'){
          const code=normalizeCode(body.code),name=typeof body.name==='string'&&body.name.length<=120?body.name.trim().replace(/\s+/gu,' '):'',grade=body.grade,classCode=body.classCode;
          if(!/^[A-F0-9]{32}$/.test(code)||name.length<5||name.split(' ').length<3||!/^\p{L}[\p{L}\p{M} .'-]*$/u.test(name)||grade!==3||typeof classCode!=='string'||!/^3\/[1-6]$/.test(classCode))return send(400,{error:'invalid_request'});
          if(token)await revoke(token).catch(()=>{});
          res.setHeader('Set-Cookie',cookie(null));const fresh=freshToken();
          const actor=await studentAccess('login_identity',JSON.stringify({code,name,grade,classCode}),fresh.slice(2));
          if(!actor||actor.role!=='student')return send(401,{error:'unauthorized'});
          res.setHeader('Set-Cookie',cookie(fresh));return send(200,{account:actor});
        }
        if(body?.action==='request_reset'){
          if(!emailValid(body.email))return send(400,{error:'invalid_request'});
          const email=body.email.trim().toLowerCase();
          if(await claimReset(email)){
            const result=await call('/request-password-reset',{method:'POST',body:{email,redirectTo:'https://'+req.headers.host+'/portal.html'}});
            if(!result)console.info('tahsili reset request not accepted by provider');
          }
          return send(200,{requested:true});
        }
        if(body?.action==='reset_password'){
          if(typeof body.token!=='string'||!/^[-A-Za-z0-9_~.%]{16,512}$/.test(body.token)||typeof body.password!=='string'||body.password.length<12||body.password.length>128)return send(400,{error:'invalid_request'});
          const result=await call('/reset-password',{method:'POST',body:{token:body.token,newPassword:body.password}});
          if(result){res.setHeader('Set-Cookie',cookie(null));return send(200,{reset:true});}
          return send(400,{error:'reset_failed'});
        }
        if(body?.action!=='login'||!emailValid(body.email)||typeof body.password!=='string'||body.password.length<8||body.password.length>256)return send(400,{error:'invalid_request'});
        if(token)await revoke(token).catch(()=>{});
        res.setHeader('Set-Cookie',cookie(null));
        const signed=await call('/sign-in/email',{method:'POST',body:{email:body.email,password:body.password,rememberMe:false}});
        token=signed?.session;if(env.VERCEL_ENV==='preview')console.info('tahsili preview sign-in issued session',validToken(token));
      }
      if(isStudentToken(token)){
        const actor=await studentAccess('resolve',token.slice(2));if(!actor||actor.role!=='student'){res.setHeader('Set-Cookie',cookie(null));return send(401,{error:'unauthorized'});}
        return send(200,{account:actor});
      }
      if(!validToken(token))return send(401,{error:'unauthorized'});
      // Fresh provider-issued JWT on every request; no JWT or session token exposed to JS.
      const jwt=await call('/token',{token});
      const actor=jwt?.token?await (await guard())(jwt.token):null;if(env.VERCEL_ENV==='preview')console.info('tahsili preview jwt and account',!!jwt?.token,!!actor);
      if(!actor){
        res.setHeader('Set-Cookie',cookie(null));
        if(req.method==='POST')await revoke(token).catch(()=>{});
        return send(401,{error:'unauthorized'});
      }
      if(req.method==='POST')res.setHeader('Set-Cookie',cookie(token));
      return send(200,{account:{id:actor.id,school_id:actor.school_id,role:actor.role,...(actor.schoolWide?{schoolWide:true}:{}),...(actor.jobTitle?{jobTitle:actor.jobTitle}:{})}});
    }catch{return send(503,{error:'service_unavailable'});}
  };
}
module.exports={factory,readCookie,sameOrigin,cookie,provider,encodeProviderSession,decodeProviderSession};


