'use strict';
// Search discoverability is an explicit launch decision, never enabled in previews.
const origin='https://throttlearts.com';
const pages={
 'index.html':['/','Throttle Arts | Automotive Art, Clocks & Lighting in Hyderabad','Real automotive parts reimagined as clocks, lighting and sculptures by Throttle Arts in Hyderabad. Explore motorsport-inspired pieces.'],
 'about/index.html':['/about/','About Throttle Arts | Automotive Art from Hyderabad','Discover the workshop story behind Throttle Arts and how automotive hardware becomes clocks, lighting and sculpture.'],
 'works/index.html':['/works/','Our Builds | Motorsport-Inspired Art | Throttle Arts','Explore the Throttle Arts collection of automotive clocks, lighting, sculptures and art made from mechanical components.'],
 'shop/index.html':['/shop/','Shop Automotive Clocks, Lighting & Art | Throttle Arts','Browse Throttle Arts clocks, lighting, sculptures and automotive art. Find a piece for your space and check current prices and availability.'],
 'blog/index.html':['/blog/','Workshop Journal | Throttle Arts','Read the Throttle Arts workshop journal about automotive parts, materials and ideas behind motorsport-inspired home decor.'],
 'product/index.html':[null,'Product Collection | Throttle Arts','Explore a piece from the Throttle Arts collection of automotive-inspired clocks, lighting, sculptures and art.']
};
const escape=s=>String(s).replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const enabled=(env=process.env)=>env.VERCEL_ENV==='production'&&env.THROTTLE_SEARCH_INDEXING==='enabled';
function head(html,file,canIndex,env=process.env){
 const entry=pages[file];
 if(!entry)return html; // cart, checkout, admin unchanged and noindex
 const [route,title,description]=entry;
 const tags=[`<meta name="description" content="${escape(description)}">`,`<meta property="og:type" content="website">`,`<meta property="og:site_name" content="Throttle Arts">`,`<meta property="og:title" content="${escape(title)}">`,`<meta property="og:description" content="${escape(description)}">`,`<meta property="og:image" content="${origin}/images/biker-garage-hero-optimized.webp">`,`<meta name="twitter:card" content="summary_large_image">`];
 const verification=env.THROTTLE_GSC_VERIFICATION;
 if(file==='index.html'&&env.VERCEL_ENV==='production'&&typeof verification==='string'&&/^[A-Za-z0-9_-]+$/.test(verification))tags.push(`<meta name="google-site-verification" content="${escape(verification)}">`);
 if(route)tags.push(`<link rel="canonical" href="${origin}${route}">`,`<meta property="og:url" content="${origin}${route}">`);
 if(canIndex)html=html.replace('<meta name="robots" content="noindex">','<meta name="robots" content="index,follow">');
 return html.replace(/<title>[^<]*<\/title>/,`<title>${escape(title)}</title>${tags.join('')}`);
}
function robots(canIndex){return canIndex?`User-agent: *\nAllow: /\nSitemap: ${origin}/sitemap.xml\n`:'User-agent: *\nDisallow: /\n'}
function sitemap(){return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${Object.values(pages).filter(([route])=>route).map(([route])=>`  <url><loc>${origin}${route}</loc></url>`).join('\n')}\n</urlset>\n`}
module.exports={enabled,head,robots,sitemap};
