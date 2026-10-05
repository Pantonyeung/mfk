import assert from 'node:assert/strict';
import {test} from 'node:test';
import {registerHooks} from 'node:module';

// Existing donor modules use bundler-style relative TS imports. Exercise their actual source.
registerHooks({resolve(specifier,context,next){
  try{return next(specifier,context);}catch(error){
    if(specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(specifier+'.ts',context);
    throw error;
  }
}});
const {createCustomerConsumerController}=await import('../src/customer-controller.ts');
const {publishedCartLine,quotePublishedCart}=await import('../src/customer-model.ts');
const observedAt='2026-10-05T16:00:00.000Z';
const product={productId:'P1',categoryId:'C1',name:'Published Rice',description:'Published description',available:true,publishedUnitPriceMinor:10000,
  optionGroups:[{optionGroupId:'G1',name:'Taste',required:true,minSelections:1,maxSelections:1,
    options:[{optionId:'O1',name:'Published option',available:true,publishedAdjustmentMinor:200}]}]};
const menu={revision:'R1',observedAt,categories:[{categoryId:'C1',name:'Published meals',sortOrder:1}],products:[product]};
const snapshot={menu,store:{storeId:'MF01',storeName:'Published Store',channelAvailable:true,observedAt},activeOrders:[],history:[],observedAt};
const blank=()=>({schemaVersion:1,storageKind:'LOCAL_NON_AUTHORITATIVE',cart:[],checkout:{name:'Customer',phone:'91234567',paymentMethod:'PAY_AT_STORE'},pendingIntents:[],preferences:{activeView:'home',activeCategoryId:null},updatedAt:observedAt});
function memory(){let value=blank();return {read:()=>structuredClone(value),write(next){value=structuredClone(next);return value;},value:()=>value};}
const line=()=>publishedCartLine(product,menu,{G1:['O1']},[],false,2,'note');
const port=(patch={})=>({portId:'MFK_CUSTOMER_PORT_V1',readSnapshot:async()=>snapshot,...patch});

test('unbound provider is explicit, retry reads data and never submits',async()=>{
  let reads=0,posts=0;
  const controller=createCustomerConsumerController(port({readSnapshot:async()=>{reads++;if(reads===1)throw new Error('V3_CUSTOMER_PROVIDER_NOT_BOUND');return snapshot;},submitOrder:async()=>{posts++;}}),memory());
  await controller.refresh();assert.equal(controller.getSnapshot().connection,'ERROR');assert.equal(controller.getSnapshot().snapshot,null);
  await controller.submit();assert.equal(posts,0);
  await controller.refresh();assert.equal(controller.getSnapshot().connection,'READY');assert.equal(controller.getSnapshot().snapshot.menu.products[0].productId,'P1');assert.equal(reads,2);
});
test('published cart reuses exact option IDs, quantity and donor draft amount; missing required choice is unavailable',()=>{
  assert.equal(publishedCartLine(product,menu,{},[],false,1,''),null);
  const cartLine=line();assert.equal(cartLine.productId,'P1');assert.equal(cartLine.selections[0].optionGroupId,'G1');assert.equal(cartLine.selections[0].optionId,'O1');assert.equal(cartLine.publishedUnitPriceMinor,10200);
  assert.equal(quotePublishedCart([cartLine],menu).totalMinor,20400);
  assert.equal(publishedCartLine({...product,variationRequired:true,variations:[{variationId:'V1',name:'Published size',available:true}]},menu,{G1:['O1']},[],false,1,''),null);
});
test('one synchronous submit flight survives timeout and reload; same-ID readback returns canonical facts',async()=>{
  const storage=memory();let posts=0;let sent;let finish;const ids=[];
  const provider=port({submitOrder:async intent=>{posts++;sent=intent;assert.equal(storage.value().pendingIntents[0].submissionId,intent.submissionId);return new Promise(resolve=>{finish=resolve;});},readSubmission:async id=>{ids.push(id);return {state:'CONFIRMED',message:'Confirmed by fixture host',orderId:'CANONICAL-5',displayCode:'D005',committedAt:observedAt,totalMinor:20400};}});
  const controller=createCustomerConsumerController(provider,storage);await controller.refresh();controller.addLine(line());
  const first=controller.submit();assert.equal(controller.submit(),first);await new Promise(resolve=>setImmediate(resolve));assert.equal(posts,1);finish({state:'UNKNOWN',message:'Timeout'});await first;
  const submission=sent.submissionId;assert.equal(controller.getSnapshot().intent.state,'UNKNOWN');
  const restored=createCustomerConsumerController(provider,storage);await restored.refresh();await restored.submit();
  assert.equal(posts,1);assert.deepEqual(ids,[submission]);assert.equal(restored.getSnapshot().intent.canonicalOrderId,'CANONICAL-5');assert.equal(restored.getSnapshot().intent.canonicalDisplay,'D005');assert.equal(restored.getSnapshot().result.totalMinor,20400);assert.equal(restored.getSnapshot().workspace.cart.length,0);
  restored.addLine(line());assert.equal(restored.getSnapshot().intent,null,'A new cart is separate from the delivered receipt');
});
test('NOT_CONNECTED retry reuses original identity and preserves the provider readiness policy',async()=>{
  const sent=[];const storage=memory();
  const controller=createCustomerConsumerController(port({submitOrder:async intent=>{sent.push(intent);return {state:'NOT_CONNECTED',message:'Existing provider readiness result'};}}),storage);
  await controller.refresh();controller.addLine(line());await controller.submit();await controller.submit();
  assert.equal(sent.length,2);assert.equal(sent[0].submissionId,sent[1].submissionId);assert.equal(sent[0].idempotencyKey,sent[1].idempotencyKey);assert.equal(storage.value().pendingIntents.length,1);
});
test('cart mutation preserves line identity, persists quantity and invalidates uploaded evidence',async()=>{
  const storage=memory();const controller=createCustomerConsumerController(port(),storage);await controller.refresh();const cartLine=line();controller.addLine(cartLine);
  controller.checkout({...controller.getSnapshot().workspace.checkout,paymentEvidence:{state:'UPLOADED',fileName:'fixture.png',mimeType:'image/png',size:10,evidenceRef:'E1'}});
  controller.quantity(cartLine.lineId,3);const restored=createCustomerConsumerController(port(),storage);
  assert.equal(restored.getSnapshot().workspace.cart[0].lineId,cartLine.lineId);assert.equal(restored.getSnapshot().workspace.cart[0].quantity,3);assert.equal(restored.getSnapshot().workspace.checkout.paymentEvidence,undefined);
});
test('upload is evidence only and a delayed upload cannot attach to an edited cart',async()=>{
  let finish;const controller=createCustomerConsumerController(port({uploadPaymentEvidence:async()=>new Promise(resolve=>{finish=resolve;})}),memory());await controller.refresh();const cartLine=line();controller.addLine(cartLine);
  const uploading=controller.uploadEvidence(new File(['fixture'],'proof.png',{type:'image/png'}));controller.quantity(cartLine.lineId,3);finish({evidenceRef:'E1'});await assert.rejects(uploading);
  assert.equal(controller.getSnapshot().workspace.checkout.paymentEvidence,undefined);assert.equal(controller.getSnapshot().intent,null);
});
test('canonical receipt amount survives a later menu change without being recalculated',async()=>{
  let current=snapshot;const controller=createCustomerConsumerController(port({readSnapshot:async()=>current,submitOrder:async()=>({state:'CONFIRMED',message:'Host confirmed',orderId:'O1',displayCode:'D1',committedAt:observedAt,totalMinor:20400})}),memory());
  await controller.refresh();controller.addLine(line());await controller.submit();current={...snapshot,menu:{...menu,revision:'R2',products:[{...product,publishedUnitPriceMinor:50000}]}};await controller.refresh();
  assert.equal(controller.getSnapshot().result.totalMinor,20400);assert.equal(controller.getSnapshot().intent.canonicalOrderId,'O1');
});
test('configured combo choice preserves child IDs and adds each published adjustment once',()=>{
  const comboProduct={...product,comboId:'COMBO-1'};
  const comboMenu={...menu,products:[comboProduct,{productId:'CHILD-P2',categoryId:'C1',name:'Published snack',available:true,publishedUnitPriceMinor:1000,optionGroups:[]}],combos:[{comboId:'COMBO-1',name:'Published combo',publishedBasePriceMinor:12000,mainPoolId:'MAIN',addonPoolIds:['SNACK']}],comboPools:[
    {poolId:'MAIN',name:'Main',kind:'MAIN_COURSE',groups:[{groupId:'MG',name:'Main group',required:true,minSelections:1,maxSelections:1,subPools:[{subPoolId:'MS',name:'Main subpool',publishedAdjustmentMinor:0,choices:[{choiceId:'MC',choiceType:'PRODUCT',productId:'P1',label:'Rice',available:true,publishedAdjustmentMinor:0}]}]}]},
    {poolId:'SNACK',name:'Snack',kind:'ADDON',addonKind:'SNACK',groups:[{groupId:'SG',name:'Snack group',required:true,minSelections:1,maxSelections:1,subPools:[{subPoolId:'SS',name:'Snack subpool',publishedAdjustmentMinor:500,choices:[{choiceId:'SC',choiceType:'PRODUCT',productId:'CHILD-P2',label:'Published snack',available:true,publishedAdjustmentMinor:200}]}]}]},
  ]};
  assert.equal(publishedCartLine(comboProduct,comboMenu,{G1:['O1']},[],true,2,''),null);
  const cartLine=publishedCartLine(comboProduct,comboMenu,{G1:['O1']},[{poolId:'SNACK',groupId:'SG',subPoolId:'SS',choiceId:'SC'}],true,2,'');
  assert.equal(cartLine.combo.selections.find(row=>row.poolId==='SNACK').productId,'CHILD-P2');assert.equal(cartLine.combo.selections.find(row=>row.poolId==='SNACK').publishedAdjustmentMinor,700);assert.equal(cartLine.publishedUnitPriceMinor,12900);assert.equal(quotePublishedCart([cartLine],comboMenu).totalMinor,25800);
});
test('an unavailable original readback stays uncertain and never retries POST',async()=>{
  let posts=0;const controller=createCustomerConsumerController(port({submitOrder:async()=>{posts++;return {state:'UNKNOWN',message:'Timeout'};},readSubmission:async()=>({state:'NOT_CONNECTED',message:'Readback unavailable'})}),memory());
  await controller.refresh();controller.addLine(line());await controller.submit();await controller.readback();await controller.submit();assert.equal(posts,1);assert.equal(controller.getSnapshot().intent.state,'UNKNOWN');
});
