'use strict';
const {allowed:reviewAllowed}=require('./preview-check.cjs');
// Production remains fail-closed unless the production deployment is explicitly enabled.
const validHost=h=>typeof h==='string'&&h.length<=253&&/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(h);
const productionAllowed=env=>env.VERCEL_ENV==='production'&&env.VERCEL_GIT_COMMIT_REF==='main'&&env.TAHSILI_ENABLE_PRODUCTION==='true'&&validHost(env.TAHSILI_PRODUCTION_HOST);
function allowed(env){return reviewAllowed(env)||productionAllowed(env);}
function allowedHost(host,env){return typeof host==='string'&&(productionAllowed(env)?host===env.TAHSILI_PRODUCTION_HOST:reviewAllowed(env)&&[env.VERCEL_URL,env.VERCEL_BRANCH_URL].includes(host));}
function providerOrigin(env){return 'https://'+(productionAllowed(env)?env.TAHSILI_PRODUCTION_HOST:env.VERCEL_URL);}
module.exports={allowed,allowedHost,providerOrigin,productionAllowed};
