'use strict';
const {randomBytes,createHash,scryptSync,timingSafeEqual}=require('node:crypto');
const SCRYPT={N:32768,r:8,p:3,maxmem:64*1024*1024};
const hashPattern=/^scrypt-v1\$([0-9a-f]{32})\$([0-9a-f]{64})$/;
const usernamePattern=/^[a-z][a-z0-9._-]{2,31}$/;
const tokenHash=token=>createHash('sha256').update(token).digest('hex');
const validPassword=p=>typeof p==='string'&&p.length>0&&p.length<=128&&Buffer.byteLength(p)<=512;
function derive(password,salt){return scryptSync(password,Buffer.from(salt,'hex'),32,SCRYPT);}
function hashPassword(password){
 if(!validPassword(password)||password.length<12)throw Error('Use a password of at least 12 and at most 128 characters.');
 const salt=randomBytes(16).toString('hex');
 return 'scrypt-v1$'+salt+'$'+derive(password,salt).toString('hex');
}
function verifyPassword(password,stored){
 const m=typeof stored==='string'&&stored.match(hashPattern);
 if(!m||!validPassword(password))return false;
 return timingSafeEqual(derive(password,m[1]),Buffer.from(m[2],'hex'));
}
function parseAccounts(json){
 if(typeof json!=='string'||json.length>16384)throw Error('Invalid named staging accounts configuration');
 let input;try{input=JSON.parse(json);}catch{throw Error('Invalid named staging accounts configuration');}
 if(!Array.isArray(input)||input.length<1||input.length>20)throw Error('Invalid named staging accounts configuration');
 const accounts=new Map();
 for(const account of input){
  if(!account||Object.keys(account).length!==3||typeof account.username!=='string'||!usernamePattern.test(account.username)||!['owner','staff'].includes(account.role)||typeof account.passwordHash!=='string'||!hashPattern.test(account.passwordHash)||accounts.has(account.username))throw Error('Invalid named staging accounts configuration');
  accounts.set(account.username,{username:account.username,role:account.role,passwordHash:account.passwordHash});
 }
 if(![...accounts.values()].some(a=>a.role==='owner'))throw Error('Named staging accounts require an owner');
 return accounts;
}
function createAuth({accountsJson=process.env.TW_STAGING_ADMIN_ACCOUNTS,clock=Date.now}={}){
 const named=accountsJson!==undefined;
 const accounts=named?parseAccounts(accountsJson):null;
 const pass=named?null:randomBytes(18).toString('base64url');
 const temporaryHash=pass?createHash('sha256').update(pass).digest():null;
 // Dummy hash ensures a wrong or unknown named account follows the same password-check work.
 const dummyHash=named?hashPassword(randomBytes(24).toString('hex')):null;
 const sessions=new Map();let failed=0,windowStart=clock();
 const mode=named?'named_staging':'temporary_test_code';
 function login(body){
  const now=clock();
  if(now-windowStart>=60_000){failed=0;windowStart=now;}
  if(failed>=5)return {status:429,error:'try_again_later'};
  let identity=null;
  if(named){
   const username=typeof body?.username==='string'?body.username:'';
   const account=accounts.get(username);
   const password=validPassword(body?.password)?body.password:'invalid-password';
   const matches=verifyPassword(password,account?.passwordHash||dummyHash);
   if(matches&&account&&body&&Object.keys(body).length===2&&Object.hasOwn(body,'username')&&Object.hasOwn(body,'password')&&validPassword(body.password))identity={username:account.username,role:account.role};
  }else{
   const supplied=validPassword(body?.password)?body.password:'';
   if(body&&Object.keys(body).length===1&&Object.hasOwn(body,'password')&&timingSafeEqual(createHash('sha256').update(supplied).digest(),temporaryHash))identity={username:'local-test',role:'owner'};
  }
  if(!identity){failed++;return {status:401,error:'invalid_sign_in'};}
  failed=0;for(const [k,v] of sessions)if(v.expires<=now)sessions.delete(k);
  if(sessions.size>=10)sessions.delete(sessions.keys().next().value);
  const token=randomBytes(32).toString('hex'),csrf=randomBytes(24).toString('hex');
  sessions.set(tokenHash(token),{csrf,expires:now+15*60_000,...identity});
  return {status:200,token,csrf,account:{...identity,mode}};
 }
 function sessionFor(req){
  const matches=(req.headers.cookie||'').split(';').map(x=>x.trim()).filter(x=>x.startsWith('twlocaladmin='));
  if(matches.length!==1)return null;
  const token=matches[0].slice(13);
  if(!/^[a-f0-9]{64}$/.test(token))return null;
  const key=tokenHash(token),s=sessions.get(key);
  if(!s||s.expires<=clock()){sessions.delete(key);return null;}
  return {...s,key};
 }
 function revoke(s){if(s)sessions.delete(s.key);}
 function canWrite(s){return s?.role==='owner';}
 function actor(s){return s.username==='local-test'&&mode==='temporary_test_code'?'staging_test_owner':'staging_'+s.role+':'+s.username;}
 function identity(s){return {username:s.username,role:s.role,mode};}
 return {pass,mode,login,sessionFor,revoke,canWrite,actor,identity};
}
module.exports={hashPassword,verifyPassword,parseAccounts,createAuth};