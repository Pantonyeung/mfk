import {describe,expect,it} from 'vitest';
import {mapCustomerOrderProjection as projectV2} from '../worker.ts';
import {mapCustomerOrderProjection as projectV3} from '../../v3admin/worker.ts';

const groups=(size:string)=>[
  {optionSetId:'SIZE',optionIds:[size]},
  {optionSetId:'OPTIONAL',optionIds:[]},
];
const child=(poolId:string,size:string)=>({
  poolId,groupId:'G',subPoolId:'B',choiceId:'C',choiceType:'PRODUCT',
  choiceLabel:'Captured child label '+poolId,productId:'P1',optionSelections:groups(size),
});
const baseLine={productId:'P1',productName:'Captured product label',quantity:2,selections:[]};
const order=(lines:unknown[])=>({
  orderId:'REORDER-OPTIONS-1',display:'038',createdAt:'2026-10-05T12:00:00.000Z',
  totalMinor:11750,paymentLabel:'CASH',fulfillmentLabel:'已完成',
  items:[{id:'P1',name:'Captured product label',qty:2,unitMinor:5875}],
  customerReorderHistoryPriceFacts:[{intentIndex:0,historicalPublishedUnitMinor:5875}],
  customerReorderIntent:lines,
});

describe.each([['V2',projectV2],['V3',projectV3]] as const)('%s stored reorder option projection',(_name,project)=>{
  const serialized=(lines:unknown[])=>{
    const stored=order(lines),before=JSON.stringify(stored);
    const output=JSON.parse(JSON.stringify(project(stored)));
    expect(JSON.stringify(stored)).toBe(before);
    expect(output.reorderPriceFacts).toEqual([{intentIndex:0,historicalPublishedUnitMinor:5875}]);
    expect(output.historicalLines[0]).toEqual({
      name:'Captured product label',quantity:2,historicalUnitLabel:'HK$58.75',historicalLineTotalLabel:'HK$117.50',
    });
    return output.reorderIntent;
  };

  it('retains standalone grouped choices, explicit empty sets and captured line facts',()=>{
    const expected={...baseLine,selectedVariationId:'V1',selectedVariationName:'Captured variation',
      selections:[{optionGroupId:'OLD',optionId:'O1',optionName:'Captured option label'}],
      optionSelections:[{optionSetId:'MULTI',optionIds:['O2','O3']},{optionSetId:'OPTIONAL',optionIds:[]}],note:'Captured note'};
    expect(serialized([{...expected,lineId:'old-line',publishedUnitPriceMinor:5875}])).toEqual([expected]);
  });

  it('retains independent child options on complete tuples for the same product and local IDs',()=>{
    const expected={...baseLine,optionSelections:[],combo:{comboId:'COMBO',comboName:'Captured combo label',
      selections:[child('MAIN','NORMAL'),child('ADDON','ALT'),{...child('ADDON','ZERO'),subPoolId:'B2'},
        {poolId:'LABEL',groupId:'G',subPoolId:'B',choiceId:'C',choiceType:'LABEL',choiceLabel:'Captured label choice'}]}};
    const stored={...expected,publishedUnitPriceMinor:5875,combo:{...expected.combo,publishedBasePriceMinor:3000,
      selections:expected.combo.selections.map(selection=>({...selection,publishedAdjustmentMinor:100}))}};
    expect(serialized([stored])).toEqual([expected]);
  });

  it('keeps legacy omission distinct from present empty arrays at line and child levels',()=>{
    const withoutOptions={poolId:'MAIN',groupId:'G',subPoolId:'B',choiceId:'C',choiceType:'PRODUCT',
      choiceLabel:'Captured legacy child',productId:'P1'};
    const expected=[{...baseLine,combo:{comboId:'LEGACY',comboName:'Captured legacy combo',selections:[withoutOptions]}},
      {...baseLine,optionSelections:[],combo:{comboId:'EMPTY',comboName:'Captured empty combo',
        selections:[{...withoutOptions,poolId:'ADDON',optionSelections:[]},withoutOptions]}}];
    const projected=serialized(expected);
    expect(projected).toEqual(expected);
    expect(Object.hasOwn(projected[0],'optionSelections')).toBe(false);
    expect(Object.hasOwn(projected[0].combo.selections[0],'optionSelections')).toBe(false);
    expect(Object.hasOwn(projected[1].combo.selections[1],'optionSelections')).toBe(false);
  });
});
