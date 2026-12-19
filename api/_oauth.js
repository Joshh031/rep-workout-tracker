// REP OAuth JWT verifier. Fail closed unless issuer, audience, account subject
// and a trusted JWKS URL are set by the REP administrator.
import {createHash,createPublicKey,verify,timingSafeEqual} from 'node:crypto';
let cache={url:'',until:0,keys:[]};
// Diagnostic outcomes are internal constants only. Never log input, claims,
// account identifiers, provider URLs, or exceptions. The public response stays generic.
function denied(check){
 console.info(JSON.stringify({event:'rep_mcp_access_denied',check}));
 return false;
}
const decode=s=>JSON.parse(Buffer.from(s,'base64url').toString('utf8'));
async function trustedKeys(url,refresh=false){
 if(!refresh&&cache.url===url&&cache.until>Date.now())return cache.keys;
 const resp=await fetch(url,{signal:AbortSignal.timeout(4000)});
 if(!resp.ok)throw Error('JWKS unavailable');
 const body=await resp.json();
 if(!Array.isArray(body.keys)||body.keys.length>100)throw Error('Invalid JWKS');
 cache={url,until:Date.now()+300000,keys:body.keys};
 return cache.keys;
}
export async function authorizeMcp(req,requiredScope='rep:read'){
 const token=String(req.headers?.authorization||'').match(/^Bearer\s+(\S+)$/i)?.[1];
 if(!token)return denied('missing');
 if(token.length>8192)return denied('format');
 const legacy=process.env.REP_CHATGPT_TOKEN||'';
 if(legacy){const a=createHash('sha256').update(token).digest(),b=createHash('sha256').update(legacy).digest();if(timingSafeEqual(a,b))return true;}
 const {REP_OAUTH_ISSUER:issuer,REP_OAUTH_AUDIENCE:audience,REP_OAUTH_SUB:subject,REP_OAUTH_JWKS_URL:jwksUrl}=process.env;
 if(!issuer||!audience||!subject||!jwksUrl)return denied('configuration');
 try{
  const url=new URL(jwksUrl);if(url.protocol!=='https:'||new URL(issuer).protocol!=='https:')return denied('configuration');
  const segments=token.split('.');if(segments.length!==3)return denied('format');
  const [h,p,s]=segments,{alg,kid}=decode(h),claims=decode(p);
  if(!['RS256','ES256'].includes(alg)||!kid||!s)return denied('header');
  const now=Math.floor(Date.now()/1000);
  if(!String(claims.scope||'').split(' ').includes(requiredScope))return denied('scope');
  if(claims.iss!==issuer)return denied('issuer');
  if(!(Array.isArray(claims.aud)?claims.aud.includes(audience):claims.aud===audience))return denied('audience');
  if(!Number.isFinite(claims.exp)||claims.exp<=now)return denied('expired');
  if(claims.nbf>now||claims.iat>now+60)return denied('time');
  if(claims.sub!==subject)return denied('account');
  const matches=k=>k.kid===kid&&k.use!=='enc'&&(!k.alg||k.alg===alg);
  let jwk=(await trustedKeys(url.href)).find(matches);
  if(!jwk)jwk=(await trustedKeys(url.href,true)).find(matches);
  if(!jwk)return denied('key');
  const key=createPublicKey({key:jwk,format:'jwk'});
  return verify('sha256',Buffer.from(h+'.'+p),alg==='ES256'?{key,dsaEncoding:'ieee-p1363'}:key,Buffer.from(s,'base64url'))||denied('signature');
 }catch{return denied('verification');}
}
