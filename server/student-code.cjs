'use strict';
const {randomBytes}=require('node:crypto');
const {validateRuntimeUrl}=require('./database.cjs');
const prefix='s.';
const isStudentToken=t=>typeof t==='string'&&/^s\.[a-f0-9]{64}$/.test(t);
const freshToken=()=>prefix+randomBytes(32).toString('hex');
const normalizeCode=v=>typeof v==='string'&&v.length<=48?v.trim().replace(/[٠-٩۰-۹]/g,c=>String(c.charCodeAt(0)-(c.charCodeAt(0)<1776?1632:1776))):'';
async function studentSession(env,action,secret,token=null){
 const {neon}=await import('@neondatabase/serverless');
 const sql=neon(validateRuntimeUrl(env.TAHSILI_RUNTIME_DATABASE_URL));
 const result=await sql`SELECT tahsili.student_session_action(${action},${secret},${token}) AS data`;
 return result[0]?.data||null;
}
module.exports={isStudentToken,freshToken,normalizeCode,studentSession};

