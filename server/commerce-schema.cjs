'use strict';
// Paise integers avoid floating-point totals. Order snapshots preserve historical prices.
const str=(maxLength,minLength=1)=>({bsonType:'string',minLength,maxLength});
const whole=(maximum,minimum=0)=>({bsonType:'int',minimum,maximum});
const money=whole(1000000000);
const date={bsonType:'date'};
const version={bsonType:'int',enum:[1]};
const flag={bsonType:'bool'};
const address={bsonType:'object',required:['name','line1','city','state','postalCode','country'],properties:{name:str(120),line1:str(200),line2:str(200,0),city:str(100),state:str(100),postalCode:str(12),country:{enum:['IN']}}};
const snap={bsonType:'object',required:['productId','name','quantity','unitPricePaise','lineTotalPaise'],properties:{productId:str(64),name:str(180),quantity:whole(99,1),unitPricePaise:money,lineTotalPaise:money}};
const schema=(required,properties)=>({$jsonSchema:{bsonType:'object',required,properties}});
const base={schemaVersion:version,createdAt:date,updatedAt:date,synthetic:flag};
const collections={
 products:{
  validator:schema(['productId','name','category','pricePaise','currency','active','inventoryMode','schemaVersion','createdAt','updatedAt'],{
   ...base,productId:str(64),name:str(180),category:str(80),description:str(4000,0),pricePaise:money,currency:{enum:['INR']},active:flag,inventoryMode:{enum:['unconfirmed','stocked','made_to_order']},stockQuantity:whole(1000000),images:{bsonType:'array',maxItems:12,items:str(500)}
  }),
  indexes:[{key:{productId:1},unique:true,name:'product_id_unique'},{key:{active:1,category:1},name:'active_category'}]
 },
 customers:{
  validator:schema(['name','schemaVersion','createdAt','updatedAt'],{
   ...base,name:str(120),email:str(254),phone:str(32),whatsappConsent:flag
  }),
  indexes:[{key:{email:1},name:'customer_email'},{key:{phone:1},name:'customer_phone'}]
 },
 orders:{
  validator:schema(['orderNumber','checkoutKey','customerId','customer','shippingAddress','items','currency','subtotalPaise','shippingPaise','taxPaise','totalPaise','status','paymentStatus','schemaVersion','createdAt','updatedAt'],{
   ...base,orderNumber:str(80),checkoutKey:str(80),customerId:{bsonType:'objectId'},customer:{bsonType:'object',required:['name'],properties:{name:str(120),email:str(254),phone:str(32)}},shippingAddress:address,
   items:{bsonType:'array',minItems:1,maxItems:50,items:snap},currency:{enum:['INR']},subtotalPaise:money,shippingPaise:money,taxPaise:money,totalPaise:money,status:{enum:['draft','pending_payment','confirmed','processing','shipped','delivered','cancelled']},paymentStatus:{enum:['unpaid','pending','paid','failed','refunded']}
  }),
  indexes:[{key:{orderNumber:1},unique:true,name:'order_number_unique'},{key:{checkoutKey:1},unique:true,name:'checkout_key_unique'},{key:{customerId:1,createdAt:-1},name:'customer_orders'},{key:{status:1,createdAt:-1},name:'order_status_date'}]
 }
};
function checkedMoney(n){if(!Number.isSafeInteger(n)||n<0||n>1000000000)throw new Error('invalid money');return n;}
function makeTotals(items,shippingPaise,taxPaise){
 if(!Array.isArray(items)||items.length<1||items.length>50)throw new Error('invalid items');
 const lines=items.map(i=>{
  if(!Number.isSafeInteger(i.quantity)||i.quantity<1||i.quantity>99)throw new Error('invalid quantity');
  return {...i,unitPricePaise:checkedMoney(i.unitPricePaise),lineTotalPaise:checkedMoney(i.quantity*i.unitPricePaise)};
 });
 const subtotalPaise=checkedMoney(lines.reduce((sum,i)=>sum+i.lineTotalPaise,0));
 return {items:lines,subtotalPaise,shippingPaise:checkedMoney(shippingPaise),taxPaise:checkedMoney(taxPaise),totalPaise:checkedMoney(subtotalPaise+shippingPaise+taxPaise)};
}
module.exports={collections,makeTotals};
