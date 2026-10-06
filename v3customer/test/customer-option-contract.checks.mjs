import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
import vm from 'node:vm';
registerHooks({resolve(specifier,context,next){try{return next(specifier,context);}catch(error){if(specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(specifier+'.ts',context);throw error;}}});
const {publishedCartLine,quotePublishedCart,publishedCartRepairs}=await import('../src/customer-model.ts');
const {configuredCustomerSelections,groupedCustomerOptions,restoreCustomerOptionSelectionState,restoreCustomerComboSelectionState,selectedCustomerComboIntent}=await import('../../v2customer/src/selection.ts');
const {repairPublishedCartLine}=await import('../../v2customer/src/local-quote.ts');
const {validateMfkCustomerOrderIntent,customerReorderIntentFromCart}=await import('../../contracts/customer-cloud-v1.ts');
const {createCustomerPendingIntent,readCustomerLocalWorkspace,writeCustomerLocalWorkspace}=await import('../../v2customer/src/persistence.ts');

// Actual source projection only: no handler, runtime store, formal quote, network or order.
function projector(path){
  const source=readFileSync(new URL(path,import.meta.url),'utf8');
  const declaration=name=>{const start=source.indexOf('function '+name+'(');assert.notEqual(start,-1);const tail=source.slice(start);const next=/\n(?:export )?(?:function|class) /.exec(tail);return next?tail.slice(0,next.index):tail;};
  const project=vm.runInNewContext(['row','rows','minorFromMoney','moneyLabel','mapCustomerOrderProjection','customerPublicSnapshot'].map(declaration).join('\n')+'\ncustomerPublicSnapshot',{});
  // The consumer receives the producer's JSON response, not values from its VM realm.
  return (...args)=>JSON.parse(JSON.stringify(project(...args)));
}
const fixtures=new Map(['v2admin','v3admin'].map(name=>[name,projector('../../'+name+'/worker.ts')]));
function source(){return {storeId:'MF01',revision:1,snapshot:{catalog:{
  categories:[{id:'FOOD',name:'Food',active:true,position:10}],
  products:[{id:'P1',categoryId:'FOOD',name:'Published main and child',basePrice:'100.00',active:true,modifierGroupIds:['SIZE','OPTIONAL']}],
  combos:[{id:'COMBO',name:'Published combo',basePrice:'40.00',active:true,mainPoolId:'MAIN',addonPoolIds:['ADDON']}],
  comboPools:[['MAIN','MAIN_COURSE','1.00','0.50'],['ADDON','ADDON','3.00','0.25']].map(([id,kind,band,adjustment])=>({id,name:id,kind,addonKind:'SNACK',groups:[{id:'G',name:id,required:true,min:1,max:1,bands:[{id:'B',name:'Band',priceAdjustment:band,active:true}],choices:[{id:'C',choiceType:'PRODUCT',productId:'P1',label:'P1',bandId:'B',priceAdjustment:adjustment,active:true}]}]})),
},optionCenter:{sets:[
  {id:'SIZE',name:'Size',selection:'SINGLE',required:true,min:1,max:1,active:true,options:[{id:'NORMAL',name:'Normal',priceAdjustment:'2.00',active:true,position:1,defaultSelected:false},{id:'ALT',name:'Alternative',priceAdjustment:'5.00',active:true,position:2,defaultSelected:true}]},
  {id:'OPTIONAL',name:'Optional',selection:'MULTI',required:false,min:0,max:2,active:true,options:[{id:'EXTRA',name:'Extra',priceAdjustment:'1.00',active:true,position:1,defaultSelected:true}]},
],productLinks:[{productId:'P1',setId:'SIZE',defaultOptionIds:['NORMAL']},{productId:'P1',setId:'OPTIONAL',defaultOptionIds:[]}]},storeSettings:{storeName:'Fixture Store'},customerChannelPolicy:{enabled:true}}};}
const menuFrom=(input=source(),runtime=[])=>fixtures.get('v3admin')(input,[],runtime).menu;
const product=menu=>menu.products.find(row=>row.productId==='P1');
const addon=(options)=>({poolId:'ADDON',groupId:'G',subPoolId:'B',choiceId:'C',...(options===undefined?{}:{optionSelections:options})});
const groups=(size,optional=[])=>[{optionSetId:'SIZE',optionIds:size},{optionSetId:'OPTIONAL',optionIds:optional}];
const comboLine=(menu=menuFrom(),state=[addon(groups(['ALT']))])=>publishedCartLine(product(menu),menu,{},state,true,2,'');
const pending=line=>createCustomerPendingIntent([line],{name:'Synthetic Customer',phone:'91234567',paymentMethod:'PAY_AT_STORE'},'1');
const parsed=intent=>validateMfkCustomerOrderIntent({...intent,schema:'MFK_CUSTOMER_ORDER_INTENT_V1',storeId:'MF01'});

for(const [name,project] of fixtures)test(name+' actual producer preserves product-link defaults, explicit empty and published constraints',()=>{
  const input=source(),before=JSON.stringify(input),menu=project(input,[],[]).menu;
  assert.equal(JSON.stringify(input),before);
  const row=product(menu);assert.deepEqual([...row.optionGroups[0].defaultOptionIds],['NORMAL']);assert.deepEqual([...row.optionGroups[1].defaultOptionIds],[]);
  assert.equal(row.optionGroups[0].selection,'SINGLE');assert.equal(row.optionGroups[0].minSelections,1);assert.equal(row.optionGroups[0].maxSelections,1);
  assert.equal(row.optionGroups[1].selection,'MULTI');assert.equal(row.optionGroups[1].maxSelections,2);
  const line=publishedCartLine(row,menu,{},[],false,2,'');assert.equal(line.publishedUnitPriceMinor,10200);assert.equal(quotePublishedCart([line],menu).totalMinor,20400);
  assert.deepEqual(line.optionSelections,groups(['NORMAL']));
});

test('optional clear and valid zero maximum survive the producer and consumer without reapplying defaults',()=>{
  const input=source();input.snapshot.optionCenter.productLinks[1].defaultOptionIds=['EXTRA'];let menu=menuFrom(input);
  const cleared=publishedCartLine(product(menu),menu,{OPTIONAL:[]},[],false,1,'');assert.equal(cleared.publishedUnitPriceMinor,10200);assert.deepEqual(cleared.optionSelections,groups(['NORMAL'],[]));
  input.snapshot.optionCenter.productLinks[1].defaultOptionIds=[];input.snapshot.optionCenter.sets[1].max=0;menu=menuFrom(input);
  assert.equal(product(menu).optionGroups[1].maxSelections,0);assert.ok(publishedCartLine(product(menu),menu,{},[],false,1,''));
  assert.equal(publishedCartLine(product(menu),menu,{OPTIONAL:['EXTRA']},[],false,1,''),null);
});

test('missing, partial or unavailable required defaults remain incomplete rather than selecting another option',()=>{
  const input=source();input.snapshot.optionCenter.productLinks[0].defaultOptionIds=[];let menu=menuFrom(input);
  assert.equal(publishedCartLine(product(menu),menu,{},[],false,1,''),null);
  input.snapshot.optionCenter.productLinks[0].defaultOptionIds=['NORMAL'];menu=menuFrom(input,[{nodeId:'OPTION:NORMAL',status:'paused'}]);
  assert.deepEqual([...configuredCustomerSelections(product(menu)).SIZE],['NORMAL']);assert.equal(publishedCartLine(product(menu),menu,{},[],false,1,''),null);
  menu=menuFrom();assert.equal(publishedCartLine(product(menu),menu,{SIZE:[]},[],false,1,''),null);
  const partial=source();Object.assign(partial.snapshot.optionCenter.sets[0],{selection:'MULTI',min:2,max:2});menu=menuFrom(partial);
  assert.equal(publishedCartLine(product(menu),menu,{},[],false,1,''),null);
});

test('same product and local IDs in main/addon keep full independent tuples, options and quantity exactly once',()=>{
  const menu=menuFrom(),line=comboLine(menu);assert.ok(line);assert.equal(line.combo.selections.length,2);
  const [main,child]=line.combo.selections;assert.equal(main.productId,child.productId);assert.equal(main.groupId,child.groupId);assert.equal(main.choiceId,child.choiceId);assert.notEqual(main.poolId,child.poolId);
  assert.deepEqual(main.optionSelections,groups(['NORMAL']));assert.deepEqual(child.optionSelections,groups(['ALT']));assert.deepEqual(line.optionSelections,[]);
  // 4000 combo + 100/50/200 main + 300/25/500 addon. No child 10000 base or duplicate main option.
  assert.equal(line.publishedUnitPriceMinor,5175);assert.equal(quotePublishedCart([line],menu).totalMinor,10350);assert.deepEqual(publishedCartRepairs([line],menu),[]);
});

test('grouped child defaults apply only to omitted sets and explicit required empty remains incomplete',()=>{
  const menu=menuFrom(),defaulted=comboLine(menu,[addon()]);assert.deepEqual(defaulted.combo.selections[1].optionSelections,groups(['NORMAL']));
  const emptyGroupList=comboLine(menu,[addon([])]);assert.deepEqual(emptyGroupList.combo.selections[1].optionSelections,groups(['NORMAL']));
  assert.equal(comboLine(menu,[addon(groups([]))]),null);
  const optionalClear=comboLine(menu,[addon(groups(['ALT'],[]))]);assert.deepEqual(optionalClear.combo.selections[1].optionSelections[1].optionIds,[]);
  const oneOmitted=comboLine(menu,[addon([{optionSetId:'OPTIONAL',optionIds:[]}])]);assert.deepEqual(oneOmitted.combo.selections[1].optionSelections,groups(['NORMAL']));
});

test('parser, reorder helper and restored cart preserve grouped explicit empty and original identity',()=>{
  const menu=menuFrom(),line=comboLine(menu),intent=pending(line),value=parsed(intent);
  assert.deepEqual(value.cart[0].optionSelections,[]);assert.deepEqual(value.cart[0].combo.selections,line.combo.selections);
  const reorder=customerReorderIntentFromCart(value.cart);assert.deepEqual(reorder[0].combo.selections.map(row=>row.optionSelections),line.combo.selections.map(row=>row.optionSelections));
  const memory=new Map(),previous=globalThis.window;globalThis.window={localStorage:{getItem:key=>memory.get(key)??null,setItem:(key,v)=>memory.set(key,v)}};
  try{
    const workspace=readCustomerLocalWorkspace();writeCustomerLocalWorkspace({...workspace,cart:[line],pendingIntents:[intent]});
    const restored=readCustomerLocalWorkspace();assert.equal(restored.pendingIntents[0].submissionId,intent.submissionId);assert.equal(restored.pendingIntents[0].idempotencyKey,intent.idempotencyKey);
    const state=restoreCustomerComboSelectionState(restored.cart[0].combo);assert.equal(state[0].productId,'P1');assert.equal(state[1].productId,'P1');
    assert.deepEqual(selectedCustomerComboIntent(product(menu),menu,state),line.combo);
  }finally{if(previous===undefined)delete globalThis.window;else globalThis.window=previous;}
});

test('saved selections and explicit optional clear survive later changed defaults without new default application',()=>{
  const original=menuFrom(),line=comboLine(original);const input=source();input.snapshot.optionCenter.productLinks[0].defaultOptionIds=['ALT'];input.snapshot.optionCenter.productLinks[1].defaultOptionIds=['EXTRA'];const changed=menuFrom(input);
  assert.equal(quotePublishedCart([line],changed).totalMinor,10350);assert.equal(quotePublishedCart([line],changed).freshness,'CURRENT');
  assert.deepEqual(repairPublishedCartLine(line,changed).combo.selections,line.combo.selections);
  const ordinary=publishedCartLine(product(original),original,{},[],false,1,'');assert.equal(quotePublishedCart([ordinary],changed).totalMinor,10200);
  assert.deepEqual(restoreCustomerOptionSelectionState(ordinary.optionSelections),{SIZE:['NORMAL'],OPTIONAL:[]});
});

test('legacy payloads keep grouped absence and addon-only cart restore remains supported',()=>{
  const menu=menuFrom(),legacy=selectedCustomerComboIntent(product(menu),menu,[addon()]);assert.equal(legacy.selections.length,1);assert.equal(legacy.selections[0].optionSelections,undefined);
  const line={lineId:'LEGACY-L',productId:'P1',productName:'Legacy',quantity:1,selections:[],combo:legacy,publishedUnitPriceMinor:4325};const value=parsed(pending(line));
  assert.equal(Object.hasOwn(value.cart[0],'optionSelections'),false);assert.equal(Object.hasOwn(value.cart[0].combo.selections[0],'optionSelections'),false);
  assert.equal(Object.hasOwn(customerReorderIntentFromCart(value.cart)[0].combo.selections[0],'optionSelections'),false);
  const restored=restoreCustomerComboSelectionState(legacy);assert.equal(Object.hasOwn(restored[0],'optionSelections'),false);
});
