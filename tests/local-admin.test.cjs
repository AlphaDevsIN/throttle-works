'use strict';const test=require('node:test'),assert=require('node:assert/strict');const {validateDraft,safeProduct}=require('../server/local-admin.cjs');
test('local admin accepts only inactive demo draft editable fields',()=>{assert.deepEqual(validateDraft({name:' Demo ',category:'Clocks',pricePaise:449900}),{name:'Demo',category:'Clocks',pricePaise:449900});for(const extra of [{active:true},{priceConfirmed:true},{synthetic:false}])assert.throws(()=>validateDraft({name:'Demo',category:'Clocks',pricePaise:1,...extra}));assert.throws(()=>validateDraft({name:'Demo',category:'Clocks',pricePaise:-1}));});
test('admin projection omits arbitrary fields and unsafe images',()=>{const p=safeProduct({productId:'1',name:'Demo',category:'Clocks',pricePaise:1,images:['javascript:bad','/images/a.jpg'],secret:'ignored'});assert.deepEqual(p.images,['/images/a.jpg']);assert.equal(p.active,false);assert.equal(p.priceConfirmed,false);assert.equal(p.secret,undefined);});

const {extendedDraft,validateUpload}=require('../server/local-admin.cjs');
const specimen={name:'Draft',category:'Art',pricePaise:100,description:'Synthetic',sku:'TEST-DRAFT',inventoryMode:'stocked',stockQuantity:3,leadTimeDays:7,upload:null,revision:0};
test('extended draft validates stock, lead time and rejects purchase activation',()=>{assert.equal(extendedDraft(specimen).values.stockQuantity,3);for(const patch of [{active:true},{synthetic:false},{priceConfirmed:true},{stockQuantity:-1},{stockQuantity:1.5},{leadTimeDays:366},{inventoryMode:'production'}])assert.throws(()=>extendedDraft({...specimen,...patch}));assert.equal(extendedDraft({...specimen,inventoryMode:'unconfirmed'}).values.stockQuantity,undefined);});
test('draft image validation accepts bounded raster file and rejects script, mismatched MIME and oversized payload',()=>{const data='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jXq0AAAAASUVORK5CYII=';const img=validateUpload({mime:'image/png',data});assert.match(img.path,/^\/images\/tw-upload-[a-f0-9]{32}\.png$/);assert.throws(()=>validateUpload({mime:'image/svg+xml',data}));assert.throws(()=>validateUpload({mime:'image/jpeg',data}));assert.throws(()=>validateUpload({mime:'image/png',data:'a'.repeat(700004)}));});
test('admin projection excludes uploaded bytes and identifies archived product',()=>{const p=safeProduct({productId:'123',name:'Draft',catalogueState:'archived',draftUploads:[{data:'secret image bytes'}],adminRevision:2});assert.equal(p.archived,true);assert.equal(p.revision,2);assert.equal(p.draftUploads,undefined);});
test('category presets and safe custom categories accepted, placeholder and unsafe input rejected',()=>{const draft={name:'Fictional product',pricePaise:100};for(const [category,expected] of [['3D Arts','3D Arts'],[' 3d arts ','3D Arts'],[' Wood  Carvings ','Wood Carvings'],['Metal & Resin','Metal & Resin']])assert.equal(validateDraft({...draft,category}).category,expected);for(const category of ['', ' ', 'Others','__other__','<script>', 'A'.repeat(81),'A\nB',{},null])assert.throws(()=>validateDraft({...draft,category}));});

test('category picker opens Others, retains custom categories and filter choices after refresh',()=>{
 const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
 const js=fs.readFileSync(path.join(__dirname,'../local-admin/admin.js'),'utf8'),html=fs.readFileSync(path.join(__dirname,'../local-admin/index.html'),'utf8');
 assert.match(html,/<option>3D Arts<\/option><option value="__other__">Others<\/option>/);
 assert.match(html,/id="custom-category-field" hidden/);
 const ui={};function elem(){return {value:'',hidden:false,disabled:false,required:false,children:[],replaceChildren(...n){this.children=n},addEventListener(k,fn){this[k]=fn},focus(){}}}
 const $=id=>ui[id]??=elem(),el=(tag,text)=>({...elem(),textContent:text});
 const context=vm.createContext({$,el,products:[{category:'Wood Carvings'}]});
 vm.runInContext(js.slice(js.indexOf('const baseCategories='),js.indexOf('const views=')),context);
 vm.runInContext('openCategoryEditor("Clocks")',context);
 assert.equal($('category').children.at(-1).textContent,'Others');assert.equal($('custom-category-field').hidden,true);
 $('category').value='__other__';$('category').change();assert.equal($('custom-category-field').hidden,false);assert.equal($('custom-category').required,true);
 $('custom-category').value='Metal Art';assert.equal(vm.runInContext('selectedCategory()',context),'Metal Art');
 vm.runInContext('openCategoryEditor("Wood Carvings");refreshCategoryFilter()',context);
 assert.equal($('category').value,'Wood Carvings');assert.equal($('custom-category-field').hidden,true);assert.ok($('filter').children.some(n=>n.value==='Wood Carvings'));
});
