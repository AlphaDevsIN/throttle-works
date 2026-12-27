'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const seo=require('../scripts/storefront-seo.cjs');
const template='<html><head><meta name="robots" content="noindex"><title>Old</title></head></html>';
test('search indexing only when production and explicitly enabled',()=>{
 for(const env of [{},{VERCEL_ENV:'preview',THROTTLE_SEARCH_INDEXING:'enabled'},{VERCEL_ENV:'production'},{VERCEL_ENV:'production',THROTTLE_SEARCH_INDEXING:'false'}])assert.equal(seo.enabled(env),false);
 assert.equal(seo.enabled({VERCEL_ENV:'production',THROTTLE_SEARCH_INDEXING:'enabled'}),true);
});
test('public pages get unique descriptive titles, canonical and social metadata',()=>{
 const files=['index.html','about/index.html','works/index.html','shop/index.html','blog/index.html'];const titles=new Set();
 for(const f of files){const preview=seo.head(template,f,false),live=seo.head(template,f,true);assert.match(preview,/content="noindex"/);assert.match(live,/content="index,follow"/);assert.match(live,/name="description" content="[^"<>]+"/);assert.match(live,/rel="canonical" href="https:\/\/throttlearts\.com\//);assert.match(live,/property="og:image"/);titles.add(live.match(/<title>([^<]+)<\/title>/)[1]);}assert.equal(titles.size,files.length);
});
test('cart, checkout and admin retain existing noindex; product canonical is dynamic',()=>{
 for(const f of ['cart/index.html','live-checkout/index.html','admin/index.html'])assert.equal(seo.head(template,f,true),template);
 const p=seo.head(template,'product/index.html',true);assert.match(p,/content="index,follow"/);assert.doesNotMatch(p,/rel="canonical"/);
});
test('sitemap only lists public canonical pages; preview robots blocks indexing',()=>{
 assert.equal(seo.robots(false),'User-agent: *\nDisallow: /\n');assert.match(seo.robots(true),/Sitemap: https:\/\/throttlearts\.com\/sitemap.xml/);
 let sitemap=seo.sitemap();assert.equal((sitemap.match(/<loc>/g)||[]).length,5);assert.doesNotMatch(sitemap,/admin|checkout|cart|preview|product\//);assert.match(sitemap,/https:\/\/throttlearts\.com\/shop\//);
});
test('optimized images preserve originals and reduce payload substantially',()=>{
 for(const n of ['biker-garage-hero','ada22540','952e88d2'])assert.ok(fs.statSync(`images/${n}-optimized.webp`).size<fs.statSync(`images/${n}.png`).size*.25);
});

test('Google verification is restricted to production homepage and rejects malformed tokens',()=>{
 const valid={VERCEL_ENV:'production',THROTTLE_GSC_VERIFICATION:'example_verification-123'};
 assert.match(seo.head(template,'index.html',true,valid),/name="google-site-verification" content="example_verification-123"/);
 for(const env of [{},{...valid,VERCEL_ENV:'preview'},{...valid,THROTTLE_GSC_VERIFICATION:'"><script>'}])assert.doesNotMatch(seo.head(template,'index.html',true,env),/google-site-verification/);
 for(const f of ['shop/index.html','cart/index.html','admin/index.html'])assert.doesNotMatch(seo.head(template,f,true,valid),/google-site-verification/);
});
