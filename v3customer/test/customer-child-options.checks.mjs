import assert from 'node:assert/strict';
import {test} from 'node:test';
import {registerHooks} from 'node:module';
registerHooks({resolve(specifier,context,next){try{return next(specifier,context);}catch(error){if(specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(specifier+'.ts',context);throw error;}}});
const {customerChildOptionState,toggleCustomerChildOption,clearCustomerChildOptionGroup}=await import('../src/customer-child-options.ts');
const {publishedCartLine,quotePublishedCart}=await import('../src/customer-model.ts');
const {restoreCustomerComboSelectionState}=await import('../../v2customer/src/selection.ts');

const key=poolId=>({poolId,groupId:'G',subPoolId:'B',choiceId:'C'});
function fixture(){
  const product={productId:'P1',categoryId:'FOOD',name:'Published Rice',description:'',available:true,publishedUnitPriceMinor:10000,comboId:'COMBO',optionGroups:[
    {optionGroupId:'SIZE',name:'Size',selection:'SINGLE',required:true,minSelections:1,maxSelections:1,defaultOptionIds:['NORMAL'],options:[{optionId:'NORMAL',name:'Normal',available:true,publishedAdjustmentMinor:200},{optionId:'ALT',name:'Alternative',available:true,publishedAdjustmentMinor:500}]},
    {optionGroupId:'OPTIONAL',name:'Extras',selection:'MULTI',required:false,minSelections:0,maxSelections:2,defaultOptionIds:[],options:[{optionId:'EXTRA',name:'Extra',available:true,publishedAdjustmentMinor:100},{optionId:'SECOND',name:'Second',available:true,publishedAdjustmentMinor:200},{optionId:'THIRD',name:'Third',available:true,publishedAdjustmentMinor:300}]},
  ]};
  const menu={revision:'FIXTURE-R1',observedAt:'2026-10-05T16:00:00Z',categories:[],products:[product],combos:[{comboId:'COMBO',name:'Combo Pack',publishedBasePriceMinor:4000,mainPoolId:'MAIN',addonPoolIds:['ADDON']}],comboPools:[
    {poolId:'MAIN',name:'Main',kind:'MAIN_COURSE',groups:[{groupId:'G',name:'Main course',required:true,minSelections:1,maxSelections:1,subPools:[{subPoolId:'B',name:'Band',publishedAdjustmentMinor:100,choices:[{choiceId:'C',choiceType:'PRODUCT',productId:'P1',label:'Published Rice',available:true,publishedAdjustmentMinor:50}]}]}]},
    {poolId:'ADDON',name:'Addon',kind:'ADDON',addonKind:'SNACK',groups:[{groupId:'G',name:'Food choice',required:true,minSelections:1,maxSelections:1,subPools:[{subPoolId:'B',name:'Band',publishedAdjustmentMinor:300,choices:[{choiceId:'C',choiceType:'PRODUCT',productId:'P1',label:'Published Rice',available:true,publishedAdjustmentMinor:25}]}]}]},
  ]};
  return {product,menu};
}
const line=(product,menu,state,quantity=2)=>publishedCartLine(product,menu,{},state,true,quantity,'');

test('selected child displays configured defaults for omitted or empty grouped lists and retains explicit set clear',()=>{
  const {product}=fixture();product.optionGroups[1].defaultOptionIds=['EXTRA'];
  assert.deepEqual(customerChildOptionState(product,key('ADDON')),{SIZE:['NORMAL'],OPTIONAL:['EXTRA']});
  assert.deepEqual(customerChildOptionState(product,{...key('ADDON'),optionSelections:[]}),{SIZE:['NORMAL'],OPTIONAL:['EXTRA']});
  assert.deepEqual(customerChildOptionState(product,{...key('ADDON'),optionSelections:[{optionSetId:'OPTIONAL',optionIds:[]}]}),{SIZE:['NORMAL'],OPTIONAL:[]});
});

test('child edit scopes a full tuple, leaving identical main product and local IDs independent',()=>{
  const {product,menu}=fixture();const before=[key('MAIN'),key('ADDON')];
  const edited=toggleCustomerChildOption(before,product,key('ADDON'),'SIZE','ALT');
  assert.equal(edited[0],before[0]);assert.equal(before[1].optionSelections,undefined);
  const cartLine=line(product,menu,edited);assert.equal(cartLine.publishedUnitPriceMinor,5175);assert.equal(quotePublishedCart([cartLine],menu).totalMinor,10350);
  assert.deepEqual(cartLine.combo.selections.map(row=>row.optionSelections[0].optionIds),[['NORMAL'],['ALT']]);
  assert.deepEqual(restoreCustomerComboSelectionState(cartLine.combo).map(row=>row.optionSelections[0].optionIds),[['NORMAL'],['ALT']]);
  assert.deepEqual(cartLine.optionSelections,[]);
});

test('MULTI maximum and per-set Clear preserve other selections through the existing cart model',()=>{
  const {product,menu}=fixture();product.optionGroups[1].defaultOptionIds=['EXTRA'];let state=[key('ADDON')];
  state=toggleCustomerChildOption(state,product,key('ADDON'),'OPTIONAL','SECOND');
  const full=toggleCustomerChildOption(state,product,key('ADDON'),'OPTIONAL','THIRD');assert.equal(full,state);
  assert.deepEqual(customerChildOptionState(product,full[0]).OPTIONAL,['EXTRA','SECOND']);
  const cleared=clearCustomerChildOptionGroup(full,product,key('ADDON'),'OPTIONAL');
  assert.deepEqual(customerChildOptionState(product,cleared[0]),{SIZE:['NORMAL'],OPTIONAL:[]});
  const cartLine=line(product,menu,cleared);assert.deepEqual(cartLine.combo.selections[1].optionSelections[1],{optionSetId:'OPTIONAL',optionIds:[]});
  // Only the main's EXTRA remains; the explicitly cleared child does not regain its default.
  assert.equal(cartLine.publishedUnitPriceMinor,4975);
});

test('clearing required child set makes Add incomplete until a real available choice is selected',()=>{
  const {product,menu}=fixture();const cleared=clearCustomerChildOptionGroup([key('ADDON')],product,key('ADDON'),'SIZE');
  assert.deepEqual(cleared[0].optionSelections[0],{optionSetId:'SIZE',optionIds:[]});assert.equal(line(product,menu,cleared),null);
  const selected=toggleCustomerChildOption(cleared,product,key('ADDON'),'SIZE','ALT');assert.ok(line(product,menu,selected));
  product.optionGroups[0].options[1].available=false;assert.equal(line(product,menu,selected),null);
});

test('SINGLE selection replaces a choice even if the published numeric maximum is larger',()=>{
  const {product,menu}=fixture();product.optionGroups[0].maxSelections=2;
  const edited=toggleCustomerChildOption([key('ADDON')],product,key('ADDON'),'SIZE','ALT');
  assert.deepEqual(customerChildOptionState(product,edited[0]).SIZE,['ALT']);assert.equal(line(product,menu,edited).publishedUnitPriceMinor,5175);
});

test('valid zero maximum and child option amounts retain the existing published price and quantity rules',()=>{
  const {product,menu}=fixture();product.optionGroups[1].maxSelections=0;
  const original=[key('ADDON')];assert.equal(toggleCustomerChildOption(original,product,key('ADDON'),'OPTIONAL','EXTRA'),original);
  const edited=toggleCustomerChildOption(original,product,key('ADDON'),'SIZE','ALT');const cartLine=line(product,menu,edited,3);
  assert.equal(cartLine.publishedUnitPriceMinor,5175);assert.equal(quotePublishedCart([cartLine],menu).totalMinor,15525);
});
