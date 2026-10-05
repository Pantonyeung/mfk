import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
import vm from 'node:vm';
registerHooks({resolve(specifier,context,next){try{return next(specifier,context);}catch(error){if(specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(specifier+'.ts',context);throw error;}}});
const root=new URL('../../../../',import.meta.url);
const {customerReorderIntentFromCart}=await import(new URL('contracts/customer-cloud-v1.ts',root));
const {buildCurrentReorderCart}=await import(new URL('v2customer/src/reorder.ts',root));
function producer(name){
  assert.ok(['v2admin','v3admin'].includes(name));
  const source=readFileSync(new URL(name+'/worker.ts',root),'utf8');
  const declaration=name=>{const start=source.indexOf('function '+name+'(');assert.notEqual(start,-1);const tail=source.slice(start),next=/\n(?:export )?(?:function|class) /.exec(tail);return next?tail.slice(0,next.index):tail;};
  const start=source.indexOf('const CUSTOMER_STAGE_BY_FULFILLMENT=');assert.notEqual(start,-1);
  const stage=source.slice(start,source.indexOf('\nfunction ',start));
  const project=vm.runInNewContext(stage+'\n'+['row','rows','minorFromMoney','moneyLabel','customerStageForFulfillment','customerHandoverState','customerPickupException','customerReorderIntentProjection','customerPaymentStatusLabel','mapCustomerOrderProjection','customerPublicSnapshot'].map(declaration).join('\n')+'\ncustomerPublicSnapshot',{customerReorderIntentFromCart});
  return (input,orders=[])=>JSON.parse(JSON.stringify(project(input,orders,[])));
}
const payload=JSON.parse(readFileSync(0,'utf8'));
const mode=process.argv[2];
const result=mode==='project'?producer(payload.name)(payload.input,payload.orders)
  :mode==='intent'?customerReorderIntentFromCart(payload.cart)
    :mode==='reorder'?buildCurrentReorderCart(payload.history,payload.menu,()=>payload.lineId,()=> '2026-10-05T18:30:00.000Z')
      :null;
assert.notEqual(result,null);process.stdout.write(JSON.stringify(result));
