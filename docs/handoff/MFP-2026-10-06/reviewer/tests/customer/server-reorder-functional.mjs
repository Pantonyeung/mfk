import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
registerHooks({resolve(specifier,context,next){try{return next(specifier,context);}catch(error){if(specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(specifier+'.ts',context);throw error;}}});
import {root,sourceSha} from '../source-root.mjs';
let count=0;
for(const name of ['v2admin','v3admin']){
  const {mapCustomerOrderProjection:project}=await import(new URL(name+'/worker.ts',root));
  const grouped=size=>[{optionSetId:'SIZE',optionIds:[size]},{optionSetId:'MILK',optionIds:[]}];
  const child=(pool,size,band='B')=>({poolId:pool,groupId:'G',subPoolId:band,choiceId:'C',choiceType:'PRODUCT',choiceLabel:'Captured '+pool+' '+band,productId:'COFFEE',optionSelections:grouped(size),publishedAdjustmentMinor:777});
  const ordinary={productId:'COFFEE',productName:'Captured Coffee',quantity:3,selectedVariationId:'V1',selectedVariationName:'Captured variation',selections:[{optionGroupId:'OLD',optionId:'OLD-A',optionName:'Captured flat option'}],optionSelections:[{optionSetId:'MILK',optionIds:['O','M']},{optionSetId:'OPTIONAL',optionIds:[]}],note:'Captured note'};
  const combo={productId:'COFFEE',productName:'Captured duo product',quantity:2,selections:[],optionSelections:[],combo:{comboId:'DUO',comboName:'Captured duo',publishedBasePriceMinor:99900,selections:[child('MAIN','A'),child('ADDON','B'),child('ADDON','A','B2'),{poolId:'LABEL',groupId:'G',subPoolId:'B',choiceId:'C',choiceType:'LABEL',choiceLabel:'Captured label'}, {poolId:'NONE',groupId:'G',subPoolId:'B',choiceId:'C',choiceType:'NONE',choiceLabel:'Captured none',optionSelections:[]}]}};
  const legacy={productId:'OLD',productName:'Captured legacy',quantity:1,selections:[],combo:{comboId:'OLD-C',comboName:'Captured old combo',selections:[{poolId:'MAIN',groupId:'G',subPoolId:'B',choiceId:'C',choiceType:'PRODUCT',choiceLabel:'Captured old child',productId:'COFFEE'}]}};
  const stored={orderId:'REVIEW-SERVER',display:'R1',createdAt:'2026-10-05T18:00:00.000Z',totalMinor:6420,paymentLabel:'CASH',fulfillmentLabel:'已完成',items:[{id:'COFFEE',name:'Captured history',qty:2,unitMinor:3210}],customerReorderHistoryPriceFacts:[{intentIndex:1,historicalPublishedUnitMinor:3210}],customerReorderIntent:[ordinary,combo,legacy]};
  const before=JSON.stringify(stored),result=project(stored);assert.equal(JSON.stringify(stored),before);
  const out=result.reorderIntent;
  assert.deepEqual(out[0],ordinary);assert.deepEqual(out[1].optionSelections,[]);assert.deepEqual(out[1].combo.selections.map(x=>[x.poolId,x.groupId,x.subPoolId,x.choiceId,x.productId,x.optionSelections]),combo.combo.selections.map(x=>[x.poolId,x.groupId,x.subPoolId,x.choiceId,x.productId,x.optionSelections]));
  assert.equal(Object.hasOwn(out[2],'optionSelections'),false);assert.equal(Object.hasOwn(out[2].combo.selections[0],'optionSelections'),false);assert.deepEqual(out[1].combo.selections[4].optionSelections,[]);
  assert.ok(Object.isFrozen(out));assert.ok(Object.isFrozen(out[0].optionSelections));assert.ok(Object.isFrozen(out[0].optionSelections[0].optionIds));assert.ok(Object.isFrozen(out[1].combo.selections[1].optionSelections[1].optionIds));
  assert.notStrictEqual(out[0].optionSelections[0].optionIds,ordinary.optionSelections[0].optionIds);assert.notStrictEqual(out[1].combo.selections[1].optionSelections,combo.combo.selections[1].optionSelections);
  const frozenJSON=JSON.stringify(out);ordinary.optionSelections[0].optionIds.reverse();combo.combo.selections[1].optionSelections[0].optionIds[0]='A';combo.combo.selections[1].optionSelections[1].optionIds.push('M');stored.items[0].unitMinor=9900;stored.customerReorderHistoryPriceFacts[0].historicalPublishedUnitMinor=9900;
  assert.equal(JSON.stringify(out),frozenJSON);assert.equal(result.amountLabel,'HK$64.20');assert.deepEqual(result.historicalLines,[{name:'Captured history',quantity:2,historicalUnitLabel:'HK$32.10',historicalLineTotalLabel:'HK$64.20'}]);assert.deepEqual(result.reorderPriceFacts,[{intentIndex:1,historicalPublishedUnitMinor:3210}]);
  const serialized=JSON.parse(JSON.stringify(result));assert.deepEqual(serialized.reorderIntent,JSON.parse(frozenJSON));assert.equal(Object.hasOwn(serialized.reorderIntent[1].combo,'publishedBasePriceMinor'),false);assert.equal(Object.hasOwn(serialized.reorderIntent[1].combo.selections[0],'publishedAdjustmentMinor'),false);
  count++;console.log('PASS '+name+' actual complete Worker projection deep-copies/freezes grouped history without aliasing or repricing');
}
console.log(JSON.stringify({sha:sourceSha,passed:count,failed:0}));
