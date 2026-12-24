'use strict';
const {extendedDraft}=require('./local-admin.cjs');
const {validateApproved}=require('./catalogue-model.cjs');
function productionDraft(input){
 if(!input||typeof input!=='object'||Array.isArray(input))throw Error('invalid draft');
 const {commerce,...rest}=input,d=extendedDraft(rest);
 if(commerce===undefined||commerce===null)return {...d,commerce:{commerceApproved:false,gstConfirmed:false}};
 if(typeof commerce!=='object'||Array.isArray(commerce)||Object.keys(commerce).length!==5||!['hsn','gstRateBps','noVariants','approved','priceBasis'].every(k=>Object.hasOwn(commerce,k))||typeof commerce.noVariants!=='boolean'||typeof commerce.approved!=='boolean'||!['gst_inclusive','no_gst_collected'].includes(commerce.priceBasis))throw Error('invalid commerce details');
 const hsn=typeof commerce.hsn==='string'?commerce.hsn.trim():'',r=commerce.gstRateBps;
 if(hsn&&!/^[0-9]{4,8}$/.test(hsn)||r!==null&&(!Number.isSafeInteger(r)||r<0||r>10000))throw Error('invalid taxation details');
 const noGst=commerce.priceBasis==='no_gst_collected';if(noGst&&(hsn||r!==null))throw Error('GST cannot be charged by unregistered seller');
 const meta={hsn,gstRateBps:r,priceBasis:commerce.priceBasis,commerceApproved:false,gstConfirmed:false,variantsConfirmedNone:commerce.noVariants};
 if(commerce.approved){
  if(!commerce.noVariants||(!noGst&&(!hsn||r===null))||d.values.pricePaise<=0)throw Error('confirmed price, GST and variants required');
  validateApproved({...d.values,priceConfirmed:true,variants:[]});
  return {...d,commerce:{...meta,commerceApproved:true,gstConfirmed:!noGst,variants:[]}};
 }
 return {...d,commerce:meta};
}
module.exports={productionDraft};
