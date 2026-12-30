'use strict';
// Server-side authorization only. Neither actors nor membership lists may come from client input.
const ROLES = new Set(['admin','deputy','teacher','student']);
const valid = a => !!a && typeof a.id === 'string' && a.id.length > 0 && typeof a.school_id === 'string' && a.school_id.length > 0 && ROLES.has(a.role) && a.status === 'active';
const sameSchool = (a,b) => !!b && a.school_id === b.school_id;
function authorize(actor, action, {target=null, sharedClass=false} = {}) {
  if (!valid(actor)) return false;
  switch(action) {
    case 'profile:read':
      return sameSchool(actor,target) && (actor.id===target.id || ((actor.role==='admin'||actor.role==='deputy'||actor.role==='teacher') && target.role==='student') || (actor.role==='teacher' && target.role==='student' && sharedClass===true));
    case 'student:manage':
      return sameSchool(actor,target) && target.role==='student' && (actor.role==='admin'||actor.role==='deputy'||actor.role==='teacher');
    case 'report:read':
      return sameSchool(actor,target) && target.role==='student' && (actor.id===target.id || actor.role==='admin' || actor.role==='deputy' || actor.role==='teacher');
    case 'bank:manage':
      return ['admin','deputy','teacher'].includes(actor.role) && sameSchool(actor,target);
    case 'role:assign':
    case 'security:manage':
      return actor.role==='admin' && sameSchool(actor,target);
    case 'assessment:attempt':
      return actor.role==='student' && sameSchool(actor,target) && actor.id===target.id;
    default: return false;
  }
}
// The adapter must validate the session with the authentication provider, not decode an unverified token.
// The account is loaded from tahsili.accounts using the verified auth_subject, never from request JSON.
function createAccessGuard({verifySession, findAccountBySubject}) {
  if(typeof verifySession!=='function'||typeof findAccountBySubject!=='function') throw new TypeError('Trusted adapters required');
  return async function authenticate(token) {
    if(typeof token!=='string'||token.length===0||token.length>8192) return null;
    try {
      const session=await verifySession(token);
      if(!session || typeof session.subject!=='string' || !session.subject || session.verified!==true) return null;
      const account=await findAccountBySubject(session.subject);
      if(!valid(account)||account.auth_subject!==session.subject) return null;
      return Object.freeze({id:account.id,school_id:account.school_id,role:account.role,status:account.status,...(account.school_wide===true?{schoolWide:true}:{}),...(typeof account.job_title==='string'&&account.job_title?{jobTitle:account.job_title}:{})});
    } catch { return null; }
  };
}
module.exports={authorize,createAccessGuard};

