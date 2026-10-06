import {afterEach,describe,expect,it,vi} from 'vitest';
import {markWhatsAppFallback,shouldApplyDurableFormalResult,shouldApplyFormalResult} from '../../v2customer/src/whatsapp-fallback-state.ts';
import {buildWhatsAppFallbackMessage} from '../../v2customer/src/whatsapp-fallback.ts';
import {readCustomerLocalWorkspace,writeCustomerLocalWorkspace} from '../../v2customer/src/persistence.ts';
import type {CustomerPendingIntent,CustomerWhatsAppFallback} from '../../v2customer/src/product-types.ts';

const intent:CustomerPendingIntent={
  submissionId:'CUSTOMER-1',
  menuRevision:'R1',
  idempotencyKey:'customer-order:CUSTOMER-1',
  createdAt:'2026-10-06T00:00:00.000Z',
  updatedAt:'2026-10-06T00:00:00.000Z',
  state:'NOT_CONNECTED',
  cart:[{
    lineId:'L1',productId:'P1',productName:'飯團',quantity:2,selections:[],
    createdAt:'2026-10-06T00:00:00.000Z',publishedUnitPriceMinor:4100,
  }],
  checkout:{name:'陳小姐',phone:'91234567',paymentMethod:'PAY_AT_STORE'},
  publishedTotalMinor:8200,
};

const fallback:CustomerWhatsAppFallback={
  enabled:true,
  phone:'85260000000',
  template:'取餐碼：{pickupCode}\n電話：{phone}\n{name}\n{items}\n總件數：{itemCount}\n總額：{total}\n{submissionId}\n{fallbackReference}',
  retryAttempts:3,
};

afterEach(()=>vi.unstubAllGlobals());

function stubLocalWorkspace(){
  const data=new Map<string,string>();
  vi.stubGlobal('window',{localStorage:{
    getItem:(key:string)=>data.get(key)??null,
    setItem:(key:string,value:string)=>{data.set(key,value);},
    removeItem:(key:string)=>{data.delete(key);},
    clear:()=>data.clear(),
    key:(index:number)=>[...data.keys()][index]??null,
    get length(){return data.size;},
  }});
}

describe('Customer WhatsApp terminal fallback',()=>{
  it('locks the same submission into WhatsApp so a late formal result cannot be applied',()=>{
    const locked=markWhatsAppFallback(intent,'2026-10-06T00:00:05.000Z');
    expect(locked.state).toBe('WHATSAPP');
    expect(locked.submissionId).toBe(intent.submissionId);
    expect(locked.idempotencyKey).toBe(intent.idempotencyKey);
    expect(shouldApplyFormalResult(locked)).toBe(false);
  });


  it('persists and reloads WhatsApp as a durable terminal state with the same formal identity',()=>{
    stubLocalWorkspace();
    const locked=markWhatsAppFallback(intent,'2026-10-06T00:00:05.000Z');
    writeCustomerLocalWorkspace({
      cart:locked.cart,
      checkout:locked.checkout,
      pendingIntents:[locked],
      preferences:{activeView:'orders',activeCategoryId:null},
    });
    const restored=readCustomerLocalWorkspace().pendingIntents[0];
    expect(restored).toMatchObject({
      state:'WHATSAPP',
      submissionId:intent.submissionId,
      idempotencyKey:intent.idempotencyKey,
    });
    expect(restored&&shouldApplyFormalResult(restored)).toBe(false);
  });

  it('drops an in-flight UNKNOWN readback when WhatsApp becomes durable before response apply',()=>{
    stubLocalWorkspace();
    writeCustomerLocalWorkspace({
      cart:intent.cart,checkout:intent.checkout,pendingIntents:[{...intent,state:'UNKNOWN'}],
      preferences:{activeView:'orders',activeCategoryId:null},
    });
    const requestStarted=readCustomerLocalWorkspace().pendingIntents[0]!;
    expect(shouldApplyFormalResult(requestStarted)).toBe(true);
    const locked=markWhatsAppFallback(requestStarted,'2026-10-06T00:00:05.000Z');
    writeCustomerLocalWorkspace({
      cart:locked.cart,checkout:locked.checkout,pendingIntents:[locked],
      preferences:{activeView:'orders',activeCategoryId:null},
    });
    expect(shouldApplyDurableFormalResult(intent.submissionId)).toBe(false);
    expect(readCustomerLocalWorkspace().pendingIntents[0]?.state).toBe('WHATSAPP');
  });

  it('drops an in-flight DELIVERED confirmation when WhatsApp becomes durable before response apply',()=>{
    stubLocalWorkspace();
    writeCustomerLocalWorkspace({
      cart:intent.cart,checkout:intent.checkout,pendingIntents:[{...intent,state:'UNKNOWN'}],
      preferences:{activeView:'orders',activeCategoryId:null},
    });
    const requestStarted=readCustomerLocalWorkspace().pendingIntents[0]!;
    const locked=markWhatsAppFallback(requestStarted,'2026-10-06T00:00:05.000Z');
    writeCustomerLocalWorkspace({
      cart:locked.cart,checkout:locked.checkout,pendingIntents:[locked],
      preferences:{activeView:'orders',activeCategoryId:null},
    });
    expect(shouldApplyDurableFormalResult(intent.submissionId)).toBe(false);
    const reloaded=readCustomerLocalWorkspace().pendingIntents[0]!;
    expect(reloaded.state).toBe('WHATSAPP');
    expect(reloaded.submissionId).toBe(intent.submissionId);
    expect(reloaded.idempotencyKey).toBe(intent.idempotencyKey);
  });

  it('keeps non-WhatsApp submissions eligible for their original formal result',()=>{
    expect(shouldApplyFormalResult(intent)).toBe(true);
  });

  it('uses phone last four digits as pickup code and emits no reference code',()=>{
    const message=buildWhatsAppFallbackMessage({
      fallback,cart:intent.cart,checkout:intent.checkout,quote:null,
      publishedTotalMinor:intent.publishedTotalMinor,pickupCode:'4567',
    });
    expect(message).toContain('取餐碼：4567');
    expect(message).toContain('電話：91234567');
    expect(message).toContain('總件數：2');
    expect(message).toContain('總額：HK$82.00');
    expect(message).not.toContain('CUSTOMER-1');
    expect(message).not.toMatch(/參考碼|fallbackReference|submissionId/);
  });
});
