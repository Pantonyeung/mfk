import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
import vm from 'node:vm';
registerHooks({resolve(specifier,context,next){try{return next(specifier,context);}catch(error){if(specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(specifier+'.ts',context);throw error;}}});
import {root} from '../source-root.mjs';
const {customerReorderIntentFromCart,validateMfkCustomerOrderIntent}=await import(new URL('contracts/customer-cloud-v1.ts',root));
const {buildCurrentReorderCart}=await import(new URL('v2customer/src/reorder.ts',root));
const {createCustomerPendingIntent}=await import(new URL('v2customer/src/persistence.ts',root));
async function producer(name){
  const {mapCustomerOrderProjection}=await import(new URL(name+'/worker.ts',root));
  const source=readFileSync(new URL(name+'/worker.ts',root),'utf8');
  const declaration=name=>{const start=source.indexOf('function '+name+'(');assert.notEqual(start,-1);const tail=source.slice(start),next=/\n(?:export )?(?:function|class) /.exec(tail);return next?tail.slice(0,next.index):tail;};
  const fn=vm.runInNewContext(['row','rows','minorFromMoney','moneyLabel','customerPublicSnapshot'].map(declaration).join('\n')+'\ncustomerPublicSnapshot',{mapCustomerOrderProjection});
  return (input,orders=[])=>JSON.parse(JSON.stringify(fn(input,orders,[])));
}
const payload=JSON.parse(readFileSync(0,'utf8')),mode=process.argv[2];
let result;
if(mode==='project')result=(await producer(payload.name))(payload.input,payload.orders);
if(mode==='intent'){
  const pending=createCustomerPendingIntent(payload.cart,{name:'Synthetic Reviewer',phone:'91234567',paymentMethod:'PAY_AT_STORE'},'1');
  const parsed=validateMfkCustomerOrderIntent({...pending,schema:'MFK_CUSTOMER_ORDER_INTENT_V1',storeId:'MF01'});
  assert.deepEqual(parsed.cart[0].combo.selections,payload.cart[0].combo.selections);
  assert.deepEqual(parsed.cart[0].optionSelections,[]);
  assert.ok(Object.isFrozen(parsed.cart[0].combo.selections[1].optionSelections[1].optionIds));
  result=customerReorderIntentFromCart(parsed.cart);
}
if(mode==='reorder')result=buildCurrentReorderCart(payload.history,payload.menu,()=>payload.lineId,()=> '2026-10-05T18:30:00.000Z');
assert.notEqual(result,undefined);process.stdout.write(JSON.stringify(result));
