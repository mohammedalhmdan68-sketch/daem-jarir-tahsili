'use strict';
const {createAccessGuard}=require('./access.cjs');
const {openRuntimeRepository}=require('./database.cjs');
const {createVerifier}=require('./session-verifier.cjs');

function buildSessionHandler({loadGuard}) {
  return async function handler(req,res){
    res.setHeader('Cache-Control','no-store, private');
    res.setHeader('Content-Type','application/json; charset=utf-8');
    res.setHeader('X-Content-Type-Options','nosniff');
    const send=(status,body)=>{res.statusCode=status;res.end(JSON.stringify(body));};
    if(req.method!=='GET'){res.setHeader('Allow','GET');return send(405,{error:'method_not_allowed'});}
    const raw=req.headers?.authorization;
    if(typeof raw!=='string'||raw.length>8200) return send(401,{error:'unauthorized'});
    const match=/^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/i.exec(raw);
    if(!match) return send(401,{error:'unauthorized'});
    try{
      const guard=await loadGuard();
      const actor=await guard(match[1]);
      if(!actor) return send(401,{error:'unauthorized'});
      // Only the verified identity and role; never return auth tokens or database secrets.
      return send(200,{account:{id:actor.id,school_id:actor.school_id,role:actor.role}});
    }catch{return send(503,{error:'service_unavailable'});}
  };
}
let guardPromise;
function getProductionGuard(){
  if(process.env.TAHSILI_ENABLE_AUTH!=='true') throw new Error('Authentication disabled');
  if(!guardPromise){
    guardPromise=(async()=>{
      const jose=await import('jose');
      const verifySession=createVerifier({jose});
      const repo=await openRuntimeRepository();
      return createAccessGuard({verifySession,findAccountBySubject:repo.findAccountBySubject});
    })().catch(error=>{guardPromise=undefined;throw error;});
  }
  return guardPromise;
}
module.exports={buildSessionHandler,handler:buildSessionHandler({loadGuard:getProductionGuard})};
