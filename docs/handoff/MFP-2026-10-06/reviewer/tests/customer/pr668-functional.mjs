import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
import vm from 'node:vm';
registerHooks({resolve(specifier,context,next){try{return next(specifier,context);}catch(error){if(specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(specifier+'.ts',context);throw error;}}});
import {root,sourceSha} from '../source-root.mjs';
const load=path=>import(new URL(path,root));
const {publishedCartLine,quotePublishedCart,publishedCartRepairs}=await load('v3customer/src/customer-model.ts');
const {restoreCustomerComboSelectionState,selectedCustomerComboIntent,selectedCustomerOptions,customerComboPublishedUnitMinor}=await load('v2customer/src/selection.ts');
const {buildCurrentReorderCart}=await load('v2customer/src/reorder.ts');
const {customerReorderIntentFromCart,validateMfkCustomerOrderIntent}=await load('contracts/customer-cloud-v1.ts');
const {createCustomerPendingIntent,readCustomerLocalWorkspace,writeCustomerLocalWorkspace}=await load('v2customer/src/persistence.ts');
function producer(name){
  const source=readFileSync(new URL(name+'/worker.ts',root),'utf8');
  const declaration=name=>{const start=source.indexOf('function '+name+'(');assert.notEqual(start,-1);const tail=source.slice(start),next=/\n(?:export )?(?:function|class) /.exec(tail);return next?tail.slice(0,next.index):tail;};
  const fn=vm.runInNewContext(['row','rows','minorFromMoney','moneyLabel','mapCustomerOrderProjection','customerPublicSnapshot'].map(declaration).join('\n')+'\ncustomerPublicSnapshot',{});
  return input=>JSON.parse(JSON.stringify(fn(input,[],[]))).menu;
}
function input(){return {storeId:'MF01',revision:9,snapshot:{catalog:{
  categories:[{id:'DRINK',name:'Drinks',active:true,position:1}],
  products:[{id:'COFFEE',categoryId:'DRINK',name:'Reviewer Coffee',basePrice:'90.00',active:true,modifierGroupIds:['SIZE','MILK']}],
  combos:[{id:'DUO',name:'Coffee duo',basePrice:'30.00',active:true,mainPoolId:'MAIN',addonPoolIds:['ADDON']}],
  comboPools:[['MAIN','MAIN_COURSE','0.20','0.30'],['ADDON','ADDON','0.40','0.50']].map(([id,kind,band,price])=>({id,name:id,kind,addonKind:'SNACK',groups:[{id:'G',name:id,required:true,min:1,max:1,bands:[{id:'B',name:'Same local band',priceAdjustment:band,active:true}],choices:[{id:'C',choiceType:'PRODUCT',productId:'COFFEE',label:'Coffee',bandId:'B',priceAdjustment:price,active:true}]}]})),
},optionCenter:{sets:[
  {id:'SIZE',name:'Size',selection:'SINGLE',required:true,min:1,max:1,active:true,options:[{id:'A',name:'Regular',priceAdjustment:'1.00',active:true},{id:'B',name:'Large',priceAdjustment:'2.00',active:true}]},
  {id:'MILK',name:'Milk',selection:'MULTI',required:false,min:0,max:2,active:true,options:[{id:'M',name:'Milk',priceAdjustment:'0.70',active:true},{id:'O',name:'Oat',priceAdjustment:'1.10',active:true}]},
],productLinks:[{productId:'COFFEE',setId:'SIZE',defaultOptionIds:['A']},{productId:'COFFEE',setId:'MILK',defaultOptionIds:['M']}]},storeSettings:{storeName:'Reviewer fixture'},customerChannelPolicy:{enabled:true}}};}
const makeMenu=producer('v3admin'),menu=makeMenu(input()),product=menu.products[0];
const grouped=(size,milk=[])=>[{optionSetId:'SIZE',optionIds:size},{optionSetId:'MILK',optionIds:milk}];
const child=options=>({poolId:'ADDON',groupId:'G',subPoolId:'B',choiceId:'C',...(options===undefined?{}:{optionSelections:options})});
const makeLine=(state=[child(grouped(['B']))])=>publishedCartLine(product,menu,{SIZE:['A'],MILK:[]},state,true,2,'review');
const line=makeLine();
const history={reorderIntent:customerReorderIntentFromCart([line]),reorderPriceFacts:[{intentIndex:0,historicalPublishedUnitMinor:3440}]};
let passed=0,failed=0;
function check(name,fn){try{fn();passed++;console.log('PASS '+name);}catch(error){failed++;console.log('FAIL '+name+'\n'+error.message);}}
check('both actual Admin projectors deliver defaults and ordinary required/default pricing',()=>{
  for(const name of ['v2admin','v3admin']){const source=input(),before=JSON.stringify(source),m=producer(name)(source);assert.equal(JSON.stringify(source),before);const ordinary=publishedCartLine(m.products[0],m,{},[],false,2,'');assert.deepEqual(ordinary.optionSelections,grouped(['A'],['M']));assert.equal(ordinary.publishedUnitPriceMinor,9170);assert.equal(quotePublishedCart([ordinary],m).totalMinor,18340);}
});
check('per-set clear, whole-child empty defaults, required clear and ordinary maximum',()=>{
  assert.equal(makeLine().publishedUnitPriceMinor,3440);
  assert.deepEqual(makeLine([child([])]).combo.selections[1].optionSelections,grouped(['A'],['M']));
  assert.equal(makeLine([child(grouped([]))]),null);
  const zero=input();zero.snapshot.optionCenter.sets[1].max=0;zero.snapshot.optionCenter.productLinks[1].defaultOptionIds=[];const m=makeMenu(zero),p=m.products[0];assert.ok(publishedCartLine(p,m,{MILK:[]},[],false,1,''));assert.equal(publishedCartLine(p,m,{MILK:['M']},[],false,1,''),null);
  assert.equal(publishedCartLine(product,menu,{SIZE:['A','B']},[],false,1,''),null);
});
check('same child product and local IDs keep full pool identity and price each option once',()=>{
  assert.equal(line.combo.selections.length,2);const [main,addon]=line.combo.selections;assert.equal(main.productId,addon.productId);assert.equal(main.groupId,addon.groupId);assert.equal(main.subPoolId,addon.subPoolId);assert.equal(main.choiceId,addon.choiceId);assert.notEqual(main.poolId,addon.poolId);assert.deepEqual(main.optionSelections,grouped(['A']));assert.deepEqual(addon.optionSelections,grouped(['B']));assert.equal(line.publishedUnitPriceMinor,3440);assert.equal(quotePublishedCart([line],menu).totalMinor,6880);
});
check('DTO parser, durable workspace and frozen history copy preserve child groups and explicit clears',()=>{
  const pending=createCustomerPendingIntent([line],{name:'Synthetic Reviewer',phone:'91234567',paymentMethod:'PAY_AT_STORE'},'1');const parsed=validateMfkCustomerOrderIntent({...pending,schema:'MFK_CUSTOMER_ORDER_INTENT_V1',storeId:'MF01'});assert.deepEqual(parsed.cart[0].combo.selections,line.combo.selections);assert.ok(Object.isFrozen(parsed.cart[0].combo.selections[1].optionSelections[1].optionIds));
  const previous=globalThis.window,memory=new Map();globalThis.window={localStorage:{getItem:key=>memory.get(key)??null,setItem:(key,v)=>memory.set(key,v)}};
  try{writeCustomerLocalWorkspace({...readCustomerLocalWorkspace(),cart:[line],pendingIntents:[pending]});const restored=readCustomerLocalWorkspace();assert.deepEqual(restored.cart[0].combo.selections,line.combo.selections);assert.deepEqual(selectedCustomerComboIntent(product,menu,restoreCustomerComboSelectionState(restored.cart[0].combo)),line.combo);assert.equal(restored.pendingIntents[0].idempotencyKey,pending.idempotencyKey);}finally{if(previous===undefined)delete globalThis.window;else globalThis.window=previous;}
  assert.deepEqual(history.reorderIntent[0].combo.selections.map(x=>x.optionSelections),line.combo.selections.map(x=>x.optionSelections));
});
check('later configured defaults do not replace saved selections or clears in quote/repair',()=>{
  const source=input();source.snapshot.optionCenter.productLinks[0].defaultOptionIds=['B'];source.snapshot.optionCenter.productLinks[1].defaultOptionIds=['O'];const changed=makeMenu(source);assert.equal(quotePublishedCart([line],changed).totalMinor,6880);assert.equal(quotePublishedCart([line],changed).freshness,'CURRENT');assert.deepEqual(publishedCartRepairs([line],changed),[]);
});
check('legacy addon-only flat-options reorder still retains its existing amount and absent grouped fields',()=>{
  const legacyCombo=selectedCustomerComboIntent(product,menu,[child()]),selections=selectedCustomerOptions(product,{SIZE:['A']});assert.equal(legacyCombo.selections.length,1);assert.equal(legacyCombo.selections[0].optionSelections,undefined);
  const oldLine={lineId:'LEGACY',productId:product.productId,productName:product.name,quantity:2,selections,combo:legacyCombo,publishedUnitPriceMinor:3190};
  const copied=buildCurrentReorderCart({reorderIntent:customerReorderIntentFromCart([oldLine]),reorderPriceFacts:[{intentIndex:0,historicalPublishedUnitMinor:3190}]},menu,()=> 'LEGACY-COPY');assert.equal(copied.cart[0].publishedUnitPriceMinor,3190);assert.equal(copied.issues.length,0);assert.equal(copied.cart[0].combo.selections[0].optionSelections,undefined);
});
check('existing V2 restored-cart edit pricing does not charge main option a second time',()=>{
  const restoredState=restoreCustomerComboSelectionState(line.combo),restoredOptions={};for(const s of line.selections)restoredOptions[s.optionGroupId]=[...(restoredOptions[s.optionGroupId]??[]),s.optionId];
  const combo=selectedCustomerComboIntent(product,menu,restoredState),flat=selectedCustomerOptions(product,restoredOptions);const actual=customerComboPublishedUnitMinor(combo,flat);console.log('V2_EDIT expected=3440 actual='+actual);assert.equal(actual,3440);
});
const reordered=buildCurrentReorderCart(history,menu,()=> 'REORDER-L',()=> '2026-10-05T18:00:00.000Z');
check('existing client reorder preserves main/addon grouped choices and optional clear',()=>{
  console.log('REORDER_CHILD_OPTIONS '+JSON.stringify(reordered.cart[0].combo.selections.map(x=>({poolId:x.poolId,optionSelections:x.optionSelections}))));assert.deepEqual(reordered.cart[0].combo.selections.map(x=>x.optionSelections),line.combo.selections.map(x=>x.optionSelections));
});
check('existing client reorder uses unchanged catalog price exactly once without false repair',()=>{
  console.log('REORDER_PRICE expected=3440 actual='+reordered.cart[0].publishedUnitPriceMinor+' issues='+reordered.issues.length);assert.equal(reordered.cart[0].publishedUnitPriceMinor,3440);assert.equal(reordered.issues.length,0);
});
console.log(JSON.stringify({sha:sourceSha,passed,failed}));if(failed)process.exitCode=1;
