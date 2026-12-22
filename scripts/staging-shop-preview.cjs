'use strict';
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');
if(!process.env.MONGODB_URI||process.argv[2]!=='--confirm-local-staging'||process.env.VERCEL_ENV==='production')throw Error('isolated staging URI and confirmation required');
process.env.VERCEL_ENV='preview';process.env.VERCEL_GIT_COMMIT_REF='feature/storefront-pages';
const api=require('../api/catalogue.js');
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.jpg':'image/jpeg','.jpeg':'image/jpeg','.png':'image/png','.webp':'image/webp','.avif':'image/avif','.svg':'image/svg+xml','.woff2':'font/woff2'};
const allowed=new Set(['/','/shop/','/product/','/cart/','/about/','/works/','/blog/','/store.js','/race-experience.js','/quick-shop.js','/room-showcase.js','/product-page.js','/catalogue-bootstrap.js','/store.css']);
const reply=(res,status,body)=>{res.writeHead(status,{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'});res.end(body);};
http.createServer(async(req,res)=>{
 try{
  const url=new URL(req.url,'http://127.0.0.1');
  if(url.pathname==='/api/catalogue'){
    res.status=function(code){this.statusCode=code;return this;};
    res.json=function(value){this.setHeader('Content-Type','application/json');this.end(JSON.stringify(value));};
    return await api(req,res);
  }
  if(req.method!=='GET')return reply(res,405,'Method not allowed');
  const p=url.pathname;
  if(!allowed.has(p)&&!/^\/images\/[A-Za-z0-9_.-]+$/.test(p))return reply(res,404,'Not found');
  const rel=p.endsWith('/')?p.slice(1)+'index.html':p.slice(1),file=path.resolve(root,rel);
  if(!file.startsWith(root+path.sep)||!types[path.extname(file).toLowerCase()])return reply(res,404,'Not found');
  const data=await fs.promises.readFile(file).catch(()=>null);if(!data)return reply(res,404,'Not found');
  res.writeHead(200,{'Content-Type':types[path.extname(file).toLowerCase()],'Cache-Control':'no-store'});res.end(data);
 }catch{reply(res,500,'Preview unavailable');}
}).listen(4173,'127.0.0.1',()=>console.log('STAGING_SHOP_LOCAL_READY http://127.0.0.1:4173/shop/'));
