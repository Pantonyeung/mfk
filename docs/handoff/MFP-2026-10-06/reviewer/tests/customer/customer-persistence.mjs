import {root} from '../source-root.mjs';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
registerHooks({resolve(specifier,context,next){try{return next(specifier,context);}catch(error){if(specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(specifier+'.ts',context);throw error;}}});
const {createCustomerConsumerController}=await import(new URL('v3customer/src/customer-controller.ts',root));
const {publishedCartLine}=await import(new URL('v3customer/src/customer-model.ts',root));
const {readCustomerLocalWorkspace}=await import(new URL('v2customer/src/persistence.ts',root));
const data=new Map();
globalThis.window={localStorage:{getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,value)}};
const observedAt='2026-10-05T16:00:00.000Z';
const product={productId:'P1',categoryId:'C1',name:'Reviewer Rice',description:'',available:true,publishedUnitPriceMinor:10000,optionGroups:[{optionGroupId:'G1',name:'Taste',required:true,minSelections:1,maxSelections:1,options:[{optionId:'O1',name:'Egg',available:true,publishedAdjustmentMinor:200}]}]};
const menu={revision:'R1',observedAt,categories:[{categoryId:'C1',name:'Rice',sortOrder:1}],products:[product]};
const snapshot={menu,store:{storeId:'MF01',storeName:'Reviewer Fixture',channelAvailable:true,observedAt},activeOrders:[],history:[],observedAt};
const draft=()=>publishedCartLine(product,menu,{G1:['O1']},[],false,2,'review');
const checkout={name:'Reviewer',phone:'91234567',paymentMethod:'PAY_AT_STORE'};
let cases=0;
async function check(name,fn){data.clear();await fn();cases++;console.log('PASS '+name);}
await check('real durable writer saves pending identity/cart before the only POST, then reload reads original canonical facts',async()=>{
  let posts=0,original;
  const provider={portId:'MFK_CUSTOMER_PORT_V1',readSnapshot:async()=>snapshot,submitOrder:async intent=>{posts++;original=intent;const saved=readCustomerLocalWorkspace();assert.equal(saved.pendingIntents[0].state,'PENDING');assert.equal(saved.pendingIntents[0].submissionId,intent.submissionId);assert.equal(saved.cart[0].lineId,intent.cart[0].lineId);return {state:'UNKNOWN',message:'Fixture timeout'};},readSubmission:async id=>{assert.equal(id,original.submissionId);return {state:'CONFIRMED',message:'Canonical reply',orderId:'CANONICAL-REVIEW',displayCode:'D006',committedAt:observedAt,totalMinor:20600};}};
  const controller=createCustomerConsumerController(provider);await controller.refresh();controller.addLine(draft());controller.checkout(checkout);await controller.submit();
  const restored=createCustomerConsumerController(provider);assert.equal(restored.getSnapshot().workspace.cart[0].quantity,2);assert.equal(restored.getSnapshot().workspace.cart[0].selections[0].optionId,'O1');assert.equal(restored.getSnapshot().intent.submissionId,original.submissionId);await restored.submit();
  assert.equal(posts,1);assert.equal(restored.getSnapshot().result.totalMinor,20600);assert.equal(restored.getSnapshot().intent.publishedTotalMinor,20400);assert.equal(restored.getSnapshot().workspace.cart.length,0);
  const delivered=createCustomerConsumerController(provider);assert.equal(delivered.getSnapshot().intent.state,'DELIVERED');assert.equal(delivered.getSnapshot().intent.canonicalOrderId,'CANONICAL-REVIEW');assert.equal(delivered.getSnapshot().intent.canonicalDisplay,'D006');
});
await check('real durable PAY_AT_STORE NOT_CONNECTED retry keeps submission and idempotency IDs after reload',async()=>{
  const sent=[];const provider={portId:'MFK_CUSTOMER_PORT_V1',readSnapshot:async()=>snapshot,submitOrder:async intent=>{sent.push(intent);return {state:'NOT_CONNECTED',message:'Fixture unavailable'};}};
  const controller=createCustomerConsumerController(provider);await controller.refresh();controller.addLine(draft());controller.checkout(checkout);await controller.submit();
  const restored=createCustomerConsumerController(provider);await restored.refresh();await restored.submit();assert.equal(sent.length,2);assert.equal(sent[0].submissionId,sent[1].submissionId);assert.equal(sent[0].idempotencyKey,sent[1].idempotencyKey);assert.equal(readCustomerLocalWorkspace().pendingIntents.length,1);
});
await check('last good catalog remains readable after provider failure while a new order cannot be submitted',async()=>{
  let available=true,posts=0;const provider={portId:'MFK_CUSTOMER_PORT_V1',readSnapshot:async()=>{if(!available)throw new Error('Fixture unavailable');return snapshot;},submitOrder:async()=>{posts++;return {state:'UNKNOWN',message:'unused'};}};
  const controller=createCustomerConsumerController(provider);await controller.refresh();controller.addLine(draft());controller.checkout(checkout);available=false;await controller.refresh();assert.equal(controller.getSnapshot().connection,'ERROR');assert.equal(controller.getSnapshot().snapshot.menu.revision,'R1');await controller.submit();assert.equal(posts,0);assert.equal(readCustomerLocalWorkspace().cart.length,1);
});
console.log(`${cases} independent production-persistence cases passed`);
