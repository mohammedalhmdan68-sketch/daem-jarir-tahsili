'use strict';
// Prepare the provider verification adapter. Production must set the branch-specific values.
function parseConfig(env) {
  const base=new URL(env.NEON_AUTH_BASE_URL);
  const jwks=new URL(env.NEON_AUTH_JWKS_URL);
  const isNeon=u=>u.protocol==='https:' && u.hostname.endsWith('.neon.tech') && !u.username && !u.password && !u.port && !u.search && !u.hash;
  if(!isNeon(base)||!isNeon(jwks)||base.origin!==jwks.origin||!base.pathname.endsWith('/auth')||
     jwks.pathname!==base.pathname+'/.well-known/jwks.json'||
     env.TAHSILI_AUTH_AUDIENCE!==base.origin)
    throw new Error('Authentication not configured');
  return {issuer:base.origin,jwks,audience:env.TAHSILI_AUTH_AUDIENCE};
}
function createVerifier({env=process.env,jose}) {
  const cfg=parseConfig(env);
  const keys=jose.createRemoteJWKSet(cfg.jwks,{timeoutDuration:4000,cooldownDuration:30000,cacheMaxAge:600000});
  return async token=>{
    if(typeof token!=='string'||token.length>8192||!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token))return null;
    try{
      const {payload}=await jose.jwtVerify(token,keys,{
        issuer:cfg.issuer,audience:cfg.audience,algorithms:['EdDSA'],
        requiredClaims:['sub','iss','aud','exp','iat'],maxTokenAge:'15 min',clockTolerance:5
      });
      if(typeof payload.sub!=='string'||!payload.sub||payload.sub.length>512) return null;
      return {subject:payload.sub,verified:true};
    }catch(e){if(env.VERCEL_ENV==='preview')console.info('tahsili preview JWT rejected',typeof e?.code==='string'?e.code:'verification_failed');return null;}
  };
}
module.exports={parseConfig,createVerifier};
