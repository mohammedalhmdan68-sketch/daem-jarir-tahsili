'use strict';
// Runtime intentionally ignores DATABASE_URL (the migration/owner credential).
function validateRuntimeUrl(raw) {
  if(typeof raw!=='string'||raw.length>4096) throw new Error('Runtime database unavailable');
  let u;
  try { u=new URL(raw); } catch { throw new Error('Runtime database unavailable'); }
  if(!['postgresql:','postgres:'].includes(u.protocol) ||
     !u.hostname.endsWith('.neon.tech') ||
     u.username!=='tahsili_runtime' ||
     !u.password || u.pathname!=='/neondb' ||
     u.searchParams.get('sslmode')!=='require' ||
     (u.port && u.port!=='5432') || u.hash)
    throw new Error('Runtime database unavailable');
  return raw;
}
function createAccountRepository(sql) {
  if(typeof sql!=='function') throw new TypeError('Database adapter required');
  return Object.freeze({
    async findAccountBySubject(subject) {
      if(typeof subject!=='string'||subject.length<1||subject.length>512) return null;
      // Tagged parameters, never SQL string concatenation.
      const rows=await sql`SELECT id, school_id, auth_subject, role, status, job_title, school_wide
        FROM tahsili.lookup_active_account_profile(${subject})`;
      if(!Array.isArray(rows)||rows.length!==1||rows[0].auth_subject!==subject) return null;
      return rows[0];
    }
  });
}
async function openRuntimeRepository(env=process.env) {
  const connection=validateRuntimeUrl(env.TAHSILI_RUNTIME_DATABASE_URL);
  const {neon}=await import('@neondatabase/serverless');
  return createAccountRepository(neon(connection));
}
module.exports={validateRuntimeUrl,createAccountRepository,openRuntimeRepository};
