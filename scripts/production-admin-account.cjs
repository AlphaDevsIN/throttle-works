'use strict';
const {hashPassword,parseAccounts,verifyPassword}=require('../server/admin-auth.cjs');
let input='';
process.stdin.setEncoding('utf8');process.stdin.on('data',d=>{input+=d;if(input.length>4096)process.exit(1);});
process.stdin.on('end',()=>{try{const b=JSON.parse(input);const out=JSON.stringify([{username:b.username,role:'owner',passwordHash:hashPassword(b.password)}]);const account=parseAccounts(out).get(b.username);if(!verifyPassword(b.password,account.passwordHash))throw Error("validation failed");process.stdout.write(out);}catch{console.error('Invalid owner configuration');process.exitCode=1;}});
