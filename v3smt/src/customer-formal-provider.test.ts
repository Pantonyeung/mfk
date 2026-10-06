import {afterEach,describe,expect,it,vi} from 'vitest';
import {createMfpCustomerFormalProviderBinding,customerCloudIntentToFormalDraft} from './customer-formal-provider.ts';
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


afterEach(()=>vi.unstubAllGlobals());

describe('Customer order-event readiness binding',()=>{
  it('opens presence only after the order-event socket opens, then drops presence when order-event dies',()=>{
    type Listener=(event?:{data?:unknown})=>void;
    class FakeWebSocket{
      static instances:FakeWebSocket[]=[];
      readonly listeners=new Map<string,Listener[]>();
      readonly url:string;
      closed=false;
      constructor(url:string){this.url=url;FakeWebSocket.instances.push(this);}
      addEventListener(type:string,listener:Listener){
        const rows=this.listeners.get(type)??[];
        rows.push(listener);this.listeners.set(type,rows);
      }
      emit(type:string,event:{data?:unknown}={}){
        for(const listener of this.listeners.get(type)??[])listener(event);
      }
      close(){this.closed=true;}
    }
    vi.stubGlobal('WebSocket',FakeWebSocket);
    const onOffline=vi.fn();
    const binding=createMfpCustomerFormalProviderBinding({deviceId:()=> 'DEVICE-1'});
    const disconnect=binding.transport.connectDoorbell({onDoorbell:vi.fn(),onOffline});
    expect(FakeWebSocket.instances).toHaveLength(1);
    const eventSocket=FakeWebSocket.instances[0]!;
    expect(eventSocket.url).toContain('/api/admin-sync/events');
    eventSocket.emit('open');
    expect(FakeWebSocket.instances).toHaveLength(2);
    const presence=FakeWebSocket.instances[1]!;
    expect(presence.url).toContain('/api/customer/smt/presence');
    expect(presence.closed).toBe(false);

    eventSocket.emit('close');
    expect(presence.closed).toBe(true);
    expect(onOffline).toHaveBeenCalledTimes(1);
    disconnect();
  });
});
