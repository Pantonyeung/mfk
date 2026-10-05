import {describe,expect,it} from 'vitest';
import {customerCloudIntentToFormalDraft} from './customer-formal-provider.ts';
import type {MfkCustomerOrderIntent} from '../../contracts/customer-cloud-v1.ts';

describe('Customer production formal provider projection',()=>{
  it('preserves qty, note, ordinary options and scoped combo child options without trusting preview money',()=>{
    const intent:MfkCustomerOrderIntent={
      schema:'MFK_CUSTOMER_ORDER_INTENT_V1',storeId:'MF01',submissionId:'SUB-1',menuRevision:'7',
      idempotencyKey:'customer-order:SUB-1',createdAt:'2026-10-06T02:00:00.000Z',updatedAt:'2026-10-06T02:00:00.000Z',
      checkout:{name:'陳小姐',phone:'91234567',paymentMethod:'PAY_AT_STORE'},
      cart:[
        {lineId:'P1',productId:'drink',productName:'Drink',quantity:2,selections:[{optionGroupId:'milk',optionId:'oat',optionName:'Oat'}],
          optionSelections:[{optionSetId:'milk',optionIds:['oat']}],note:'少冰',publishedUnitPriceMinor:5200},
        {lineId:'C1',productId:'meal-root',productName:'Meal',quantity:1,selections:[],publishedUnitPriceMinor:6100,
          combo:{comboId:'meal',comboName:'Meal',publishedBasePriceMinor:5000,selections:[
            {poolId:'main',groupId:'g',subPoolId:'b',choiceId:'choice',choiceType:'PRODUCT',choiceLabel:'Drink',productId:'drink',publishedAdjustmentMinor:100,
              optionSelections:[{optionSetId:'milk',optionIds:['soy']}]},
            {poolId:'addon',groupId:'g',subPoolId:'b',choiceId:'choice',choiceType:'PRODUCT',choiceLabel:'Drink',productId:'drink',publishedAdjustmentMinor:100,
              optionSelections:[{optionSetId:'milk',optionIds:['oat']}]},
          ]}},
      ],
    };
    const formal=customerCloudIntentToFormalDraft(intent);
    expect(formal).toMatchObject({schema:'mfp.ordering.intent.draft.v1',serviceMode:'takeaway'});
    expect(formal.lines[0]).toMatchObject({kind:'PRODUCT',productId:'drink',quantity:2,note:'少冰',optionSelections:[{optionSetId:'milk',optionIds:['oat']}]});
    expect(formal.lines[1]).toMatchObject({kind:'COMBO',comboId:'meal',quantity:1,comboSelections:[
      {poolId:'main',groupId:'g',subPoolId:'b',choiceId:'choice',productId:'drink',optionSelections:[{optionSetId:'milk',optionIds:['soy']}]},
      {poolId:'addon',groupId:'g',subPoolId:'b',choiceId:'choice',productId:'drink',optionSelections:[{optionSetId:'milk',optionIds:['oat']}]},
    ]});
    expect(JSON.stringify(formal)).not.toContain('publishedUnitPriceMinor');
    expect(JSON.stringify(formal)).not.toContain('publishedAdjustmentMinor');
  });
});
