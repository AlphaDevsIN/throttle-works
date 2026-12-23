'use strict';
const {hashPassword,parseAccounts}=require('../server/admin-auth.cjs');
try{
 if(process.argv[2]!=='--configure-local-staging'||process.env.VERCEL_ENV==='production')throw Error('Local staging only');
 const e=process.env;
 const accounts=[{username:e.TW_LOCAL_OWNER_USERNAME,role:'owner',passwordHash:hashPassword(e.TW_LOCAL_OWNER_PASSWORD)}];
 if(e.TW_LOCAL_STAFF_USERNAME)accounts.push({username:e.TW_LOCAL_STAFF_USERNAME,role:'staff',passwordHash:hashPassword(e.TW_LOCAL_STAFF_PASSWORD)});
 const json=JSON.stringify(accounts);parseAccounts(json);process.stdout.write(json);
}catch{console.error('Staging account configuration rejected');process.exitCode=1;}