import {describe,expect,it,vi} from 'vitest';

import {
  createMfpCanonicalOrderNativeAuthority,
  createMfpFormalBusinessNativeTransport,
  createMfpFormalCheckoutNativeAuthority,
} from './formal-business-native-transport.ts';
import type {MfpNativeBridge} from './a9-runtime.ts';
import type {MfpFormalCheckoutValidationRequest} from './checkout-domain.ts';
import type {MfpStoreKernelCommandEnvelope} from './store-kernel-port.ts';

const candidate='runtime-candidate-mfk-69adb1121567';
const runtimeUrl=()=>new URL(`https://appassets.androidplatform.net/runtime/index.html?releaseId=${candidate}&runtimeVersion=${candidate}&runtimeChannel=candidate`);
const command:MfpStoreKernelCommandEnvelope=Object.freeze({
  schema:'mfp.store-kernel.command.v1',storeId:'MF01',deviceId:'PAD-01',staffSessionRef:'SESSION-01',
  submissionId:'SUB-01',idempotencyKey:'IDEMP-01',commandType:'CHECKOUT_PAYMENT_CONFIRM',
  expectedRevision:'PRICE-8',payload:Object.freeze({review:{quoteRef:'QUOTE-1'}}),createdAt:'2026-10-02T06:02:00.000Z',
});
const checkoutValidation=Object.freeze({
  schema:'mfp.checkout.validation.request.v1',
  intent:command.payload instanceof Object&&'intent' in command.payload
    ?command.payload.intent
    :Object.freeze({schema:'mfp.ordering.intent.draft.v1'}),
  channelId:'WALK_IN',tenderId:'CASH',studentDiscountIntent:null,
}) as unknown as MfpFormalCheckoutValidationRequest;

function environment(bridge:MfpNativeBridge){
  return{
    currentUrl:runtimeUrl,bridge:()=>bridge,listenWindow:()=>()=>undefined,randomUUID:()=> 'request-1',
    setTimer:(callback:()=>void)=>setTimeout(callback,1000),clearTimer:(timer:unknown)=>clearTimeout(timer as ReturnType<typeof setTimeout>),
  };
}

describe('MFP V3 A9R bounded formal native transport',()=>{
  it('submits only the high-level formal command and never a low-level Store Kernel operation',async()=>{
    let listener:(event:{data:unknown})=>void=()=>{};
    const posted:string[]=[];
    const bridge:MfpNativeBridge={
      addEventListener(_type,value){listener=value;},removeEventListener(){},
      postMessage(raw){
        posted.push(raw);
        const request=JSON.parse(raw);
        queueMicrotask(()=>listener({data:JSON.stringify({
          protocolVersion:1,type:'mfp.store-kernel.submission.result.v1',schema:'mfp.store-kernel.submission.result.v1',
          requestId:request.requestId,submissionId:'SUB-01',state:'REJECTED',rejectionCode:'MFP_SECURITY_PRODUCTION_BINDING_MISSING',
        })}));
      },
    };
    const transport=createMfpFormalBusinessNativeTransport(environment(bridge));

    await expect(transport.submitCommand(command)).resolves.toMatchObject({state:'REJECTED'});
    expect(JSON.parse(posted[0]!)).toMatchObject({
      protocolVersion:1,type:'mfp.store-kernel.command.v1',schema:'mfp.store-kernel.command.v1',
      submissionId:'SUB-01',commandType:'CHECKOUT_PAYMENT_CONFIRM',
    });
    expect(posted[0]).not.toContain('store.kernel.commit.v1');
    expect(transport).not.toHaveProperty('sendRaw');
  });

  it('reads back by the original store device session and submission identity only',async()=>{
    let listener:(event:{data:unknown})=>void=()=>{};
    const postMessage=vi.fn((raw:string)=>{
      const request=JSON.parse(raw);
      queueMicrotask(()=>listener({data:JSON.stringify({
        protocolVersion:1,type:'mfp.store-kernel.submission.result.v1',schema:'mfp.store-kernel.submission.result.v1',
        requestId:request.requestId,submissionId:'SUB-01',state:'UNKNOWN',readbackRequired:true,retryPermitted:false,
      })}));
    });
    const bridge:MfpNativeBridge={addEventListener(_type,value){listener=value;},removeEventListener(){},postMessage};
    const transport=createMfpFormalBusinessNativeTransport(environment(bridge));

    await expect(transport.readSubmission(command)).resolves.toMatchObject({state:'UNKNOWN'});
    expect(JSON.parse(postMessage.mock.calls[0]![0])).toEqual({
      protocolVersion:1,type:'mfp.store-kernel.submission.read.v1',requestId:'mfp-formal-request-1',
      storeId:'MF01',deviceId:'PAD-01',staffSessionRef:'SESSION-01',submissionId:'SUB-01',
    });
  });

  it('fails closed without posting in public browser mode',async()=>{
    const bridge={postMessage:vi.fn()};
    const transport=createMfpFormalBusinessNativeTransport({...environment(bridge),currentUrl:()=>new URL('https://mfp.example.com/')});
    await expect(transport.submitCommand(command)).rejects.toThrow('MFP_NATIVE_MUTATION_DISABLED_PUBLIC');
    expect(bridge.postMessage).not.toHaveBeenCalled();
  });

  it('validates checkout through the high-level native quote capability and refreshes canonical tenders',async()=>{
    let listener:(event:{data:unknown})=>void=()=>{};
    const posted:string[]=[];
    const onTenders=vi.fn();
    const bridge:MfpNativeBridge={
      addEventListener(_type,value){listener=value;},removeEventListener(){},
      postMessage(raw){
        posted.push(raw);
        const request=JSON.parse(raw);
        queueMicrotask(()=>listener({data:JSON.stringify({
          protocolVersion:1,type:'mfp.checkout.validation.result.v1',schema:'mfp.checkout.validation.result.v1',
          requestId:request.requestId,state:'VALID',
          quote:{
            quoteRef:'QUOTE-1',formalRevision:'QUOTE-REV-1',currency:'HKD',
            lines:[{cartLineId:'LINE-1',quantity:1,formalUnitMinor:5000,formalLineTotalMinor:5000,studentDiscountEligible:false}],
            discounts:[],formalSubtotalMinor:5000,formalDiscountMinor:0,formalTotalDueMinor:5000,
            acceptedTenderIds:['CASH'],validatedAt:'2026-12-01T03:00:00.000Z',
          },
          tenders:[{id:'CASH',label:'Cash',enabled:true,kind:'CASH'}],
        })}));
      },
    };
    const authority=createMfpFormalCheckoutNativeAuthority({
      identity:()=>({storeId:'MF01',deviceId:'PAD-01',staffSessionRef:'SESSION-01'}),onTenders,
    },environment(bridge));

    await expect(authority.validateCheckout(checkoutValidation)).resolves.toMatchObject({
      state:'VALID',quote:{quoteRef:'QUOTE-1',formalTotalDueMinor:5000},
    });
    expect(onTenders).toHaveBeenCalledWith([{id:'CASH',label:'Cash',enabled:true}]);
    expect(JSON.parse(posted[0]!)).toMatchObject({
      protocolVersion:1,type:'mfp.checkout.validation.request.v1',schema:'mfp.checkout.validation.request.v1',
      storeId:'MF01',deviceId:'PAD-01',staffSessionRef:'SESSION-01',channelId:'WALK_IN',tenderId:'CASH',
    });
    expect(posted[0]).not.toContain('aggregateType');
    expect(posted[0]).not.toContain('store.kernel.commit.v1');
  });

  it('never posts checkout validation from public acceptance',async()=>{
    const bridge={postMessage:vi.fn()};
    const authority=createMfpFormalCheckoutNativeAuthority({
      identity:()=>({storeId:'MF01',deviceId:'PAD-01',staffSessionRef:'SESSION-01'}),
    },{...environment(bridge),currentUrl:()=>new URL('https://mfp.example.com/')});

    await expect(authority.validateCheckout(checkoutValidation)).rejects.toThrow('MFP_NATIVE_MUTATION_DISABLED_PUBLIC');
    expect(bridge.postMessage).not.toHaveBeenCalled();
  });

  it('fails closed when a VALID native quote omits its canonical tender snapshot',async()=>{
    let listener:(event:{data:unknown})=>void=()=>{};
    const bridge:MfpNativeBridge={
      addEventListener(_type,value){listener=value;},removeEventListener(){},
      postMessage(raw){
        const request=JSON.parse(raw);
        queueMicrotask(()=>listener({data:JSON.stringify({
          protocolVersion:1,type:'mfp.checkout.validation.result.v1',schema:'mfp.checkout.validation.result.v1',
          requestId:request.requestId,state:'VALID',
          quote:{
            quoteRef:'QUOTE-1',formalRevision:'QUOTE-REV-1',currency:'HKD',
            lines:[{cartLineId:'LINE-1',quantity:1,formalUnitMinor:5000,formalLineTotalMinor:5000,studentDiscountEligible:false}],
            discounts:[],formalSubtotalMinor:5000,formalDiscountMinor:0,formalTotalDueMinor:5000,
            acceptedTenderIds:['CASH'],validatedAt:'2026-12-01T03:00:00.000Z',
          },
        })}));
      },
    };
    const authority=createMfpFormalCheckoutNativeAuthority({
      identity:()=>({storeId:'MF01',deviceId:'PAD-01',staffSessionRef:'SESSION-01'}),
    },environment(bridge));

    await expect(authority.validateCheckout(checkoutValidation)).rejects.toThrow('MFP_NATIVE_CHECKOUT_TENDERS_INVALID');
  });

  it('does not let an older native validation overwrite the newest canonical tender snapshot',async()=>{
    const listeners=new Set<(event:{data:unknown})=>void>();
    const posted:Record<string,unknown>[]=[];
    const onTenders=vi.fn();
    let sequence=0;
    const bridge:MfpNativeBridge={
      addEventListener(_type,value){listeners.add(value);},
      removeEventListener(_type,value){listeners.delete(value);},
      postMessage(raw){posted.push(JSON.parse(raw));},
    };
    const authority=createMfpFormalCheckoutNativeAuthority({
      identity:()=>({storeId:'MF01',deviceId:'PAD-01',staffSessionRef:'SESSION-01'}),onTenders,
    },{...environment(bridge),randomUUID:()=>`request-${++sequence}`});
    const respond=(request:Record<string,unknown>,quoteRef:string,tenderId:string)=>{
      const payload=JSON.stringify({
        protocolVersion:1,type:'mfp.checkout.validation.result.v1',schema:'mfp.checkout.validation.result.v1',
        requestId:request.requestId,state:'VALID',
        quote:{
          quoteRef,formalRevision:`${quoteRef}-REV`,currency:'HKD',
          lines:[{cartLineId:'LINE-1',quantity:1,formalUnitMinor:5000,formalLineTotalMinor:5000,studentDiscountEligible:false}],
          discounts:[],formalSubtotalMinor:5000,formalDiscountMinor:0,formalTotalDueMinor:5000,
          acceptedTenderIds:[tenderId],validatedAt:'2026-12-01T03:00:00.000Z',
        },
        tenders:[{id:tenderId,label:tenderId,enabled:true,kind:tenderId==='CASH'?'CASH':'NON_CASH'}],
      });
      for(const listener of [...listeners])listener({data:payload});
    };

    const older=authority.validateCheckout(checkoutValidation);
    const newer=authority.validateCheckout(checkoutValidation);
    respond(posted[1]!,'QUOTE-NEW','FPS');
    await newer;
    respond(posted[0]!,'QUOTE-OLD','CASH');
    await older;

    expect(onTenders).toHaveBeenCalledTimes(1);
    expect(onTenders).toHaveBeenLastCalledWith([{id:'FPS',label:'FPS',enabled:true}]);
  });
});

describe('formal native protocol isolation',()=>{
  function harness(){
    let listener:(event:{data:unknown})=>void=()=>{};
    const posted:Record<string,unknown>[]=[];
    const bridge:MfpNativeBridge={addEventListener(_type,value){listener=value;},removeEventListener(){},postMessage(raw){posted.push(JSON.parse(raw));}};
    const reply=(value:Record<string,unknown>)=>listener({data:JSON.stringify({
      protocolVersion:1,type:'mfp.store-kernel.submission.result.v1',schema:'mfp.store-kernel.submission.result.v1',
      requestId:posted.at(-1)?.requestId,submissionId:command.submissionId,state:'REJECTED',rejectionCode:'EXPECTED_REVISION_STALE',...value,
    })});
    return {posted,reply,bridge,transport:createMfpFormalBusinessNativeTransport(environment(bridge))};
  }

  it('does not let extra runtime command fields change the bounded bridge operation',async()=>{
    const value=harness();
    const pending=value.transport.submitCommand({...command,type:'unexpected.operation',protocolVersion:9,requestId:'INJECTED',mutations:[]} as MfpStoreKernelCommandEnvelope);
    value.reply({});await pending;
    expect(value.posted[0]).toEqual({protocolVersion:1,type:'mfp.store-kernel.command.v1',...command,requestId:'mfp-formal-request-1'});
  });

  it.each([
    {protocolVersion:2},
    {schema:'foreign.result.v1'},
    {submissionId:'SUB-OTHER'},
  ])('does not settle on a wrong result identity or protocol: %j',async invalid=>{
    const value=harness();let settled=false;
    const pending=value.transport.submitCommand(command).then(result=>{settled=true;return result;});
    value.reply(invalid);await Promise.resolve();
    expect(settled).toBe(false);
    value.reply({});await expect(pending).resolves.toMatchObject({state:'REJECTED',submissionId:command.submissionId});
  });

  it('ignores a foreign failure message with the same request ID',async()=>{
    const value=harness();const pending=value.transport.submitCommand(command);
    value.reply({type:'unrelated.failure',status:'failed',errorCode:'FOREIGN_FAILURE'});value.reply({});
    await expect(pending).resolves.toMatchObject({state:'REJECTED',rejectionCode:'EXPECTED_REVISION_STALE'});
  });
});


describe('MFK POS canonical order native read wiring',()=>{
  const canonicalOrder={
    orderId:'ORDER-1',submissionId:'SUB-ORDER-1',idempotencyKey:'IDEMP-ORDER-1',displayNumber:'001',source:'WALK_IN',createdAt:'2026-10-04T10:00:00.000Z',
    revision:3,lifecycleState:'ACTIVE',fulfillmentState:'IN_PROGRESS',effectiveTenderId:'CASH',
    tenderAudit:['CASH'],
    recognizedAmountMinor:5000,outstandingAmountMinor:0,refundableAmountMinor:5000,serviceMode:'TAKEAWAY',
    items:[{
      lineId:'LINE-1',productId:'P1',name:'飯團',quantity:1,unitMinor:5000,options:['少飯'],combo:'A餐',
      optionSelections:[{optionSetId:'RICE',optionIds:['LESS_RICE']}],
      comboSelections:[{poolId:'MAIN',groupId:'G1',subPoolId:'RICE',choiceId:'RB1',choiceType:'PRODUCT',productId:'P1'}],
    }],
    adjustments:[],
  } as const;

  it('reads a bounded authenticated list and preserves canonical money/options/combo snapshot',async()=>{
    let listener:(event:{data:unknown})=>void=()=>{};
    const posted:Record<string,unknown>[]=[];
    const bridge:MfpNativeBridge={
      addEventListener(_type,value){listener=value;},removeEventListener(){},
      postMessage(raw){
        const request=JSON.parse(raw) as Record<string,unknown>;posted.push(request);
        queueMicrotask(()=>listener({data:JSON.stringify({
          protocolVersion:1,type:'mfp.store-kernel.orders.list.result.v1',schema:'mfp.canonical-orders.list.v1',
          requestId:request.requestId,storeId:'MF01',readAt:'2026-10-04T10:01:00.000Z',orders:[canonicalOrder],
        })}));
      },
    };
    const authority=createMfpCanonicalOrderNativeAuthority({
      identity:()=>({storeId:'MF01',deviceId:'PAD-01',staffSessionRef:'SESSION-01'}),listLimit:100,
    },environment(bridge));

    await expect(authority.readOrders()).resolves.toMatchObject({
      storeId:'MF01',orders:[{orderId:'ORDER-1',revision:3,recognizedAmountMinor:5000,
        submissionId:'SUB-ORDER-1',idempotencyKey:'IDEMP-ORDER-1',tenderAudit:['CASH'],
        items:[{options:['少飯'],combo:'A餐',optionSelections:[{optionSetId:'RICE',optionIds:['LESS_RICE']}],
          comboSelections:[{choiceId:'RB1',productId:'P1'}]}]}],
    });
    expect(posted[0]).toEqual({
      protocolVersion:1,type:'mfp.store-kernel.orders.list.v1',requestId:'mfp-order-read-request-1',
      storeId:'MF01',deviceId:'PAD-01',staffSessionRef:'SESSION-01',limit:100,
    });
  });

  it('reads exact detail, returns missing honestly, and never posts from public browser mode',async()=>{
    let listener:(event:{data:unknown})=>void=()=>{};
    let found=true;
    const bridge:MfpNativeBridge={
      addEventListener(_type,value){listener=value;},removeEventListener(){},
      postMessage(raw){
        const request=JSON.parse(raw) as Record<string,unknown>;
        queueMicrotask(()=>listener({data:JSON.stringify({
          protocolVersion:1,type:'mfp.store-kernel.order.read.result.v1',schema:'mfp.canonical-order.read.v1',
          requestId:request.requestId,storeId:'MF01',orderId:request.orderId,found,
          order:found?canonicalOrder:null,
        })}));
      },
    };
    const identity=()=>({storeId:'MF01',deviceId:'PAD-01',staffSessionRef:'SESSION-01'});
    const authority=createMfpCanonicalOrderNativeAuthority({identity},environment(bridge));
    await expect(authority.readOrder('ORDER-1')).resolves.toMatchObject({
      orderId:'ORDER-1',submissionId:'SUB-ORDER-1',effectiveTenderId:'CASH',tenderAudit:['CASH'],
    });
    found=false;
    await expect(authority.readOrder('ORDER-MISSING')).resolves.toBeNull();

    const publicBridge={postMessage:vi.fn()};
    const publicAuthority=createMfpCanonicalOrderNativeAuthority(
      {identity},
      {...environment(publicBridge),currentUrl:()=>new URL('https://mfp.example.com/')},
    );
    await expect(publicAuthority.readOrders()).rejects.toThrow('MFP_NATIVE_READ_DISABLED_PUBLIC');
    expect(publicBridge.postMessage).not.toHaveBeenCalled();
  });

  it('rejects a correct detail wrapper carrying a different nested canonical order identity',async()=>{
    let listener:(event:{data:unknown})=>void=()=>{};
    const bridge:MfpNativeBridge={
      addEventListener(_type,value){listener=value;},removeEventListener(){},
      postMessage(raw){
        const request=JSON.parse(raw) as Record<string,unknown>;
        queueMicrotask(()=>listener({data:JSON.stringify({
          protocolVersion:1,type:'mfp.store-kernel.order.read.result.v1',schema:'mfp.canonical-order.read.v1',
          requestId:request.requestId,storeId:'MF01',orderId:request.orderId,found:true,
          order:{...canonicalOrder,orderId:'ORDER-OTHER'},
        })}));
      },
    };
    const authority=createMfpCanonicalOrderNativeAuthority({
      identity:()=>({storeId:'MF01',deviceId:'PAD-01',staffSessionRef:'SESSION-01'}),
    },environment(bridge));

    await expect(authority.readOrder('ORDER-1')).rejects.toThrow('MFP_ORDER_READBACK_INVALID');
  });


  it('reads canonical runtime capacity and fails closed on malformed capacity state',async()=>{
    let listener:(event:{data:unknown})=>void=()=>{};
    let malformed=false;
    const posted:Record<string,unknown>[]=[];
    const bridge:MfpNativeBridge={
      addEventListener(_type,value){listener=value;},removeEventListener(){},
      postMessage(raw){
        const request=JSON.parse(raw) as Record<string,unknown>;posted.push(request);
        queueMicrotask(()=>listener({data:JSON.stringify({
          protocolVersion:1,type:'mfp.store-kernel.capacity.read.result.v1',schema:'mfp.runtime-capacity.read.v1',
          requestId:request.requestId,storeId:'MF01',readAt:'2026-10-06T02:00:00.000Z',
          businessDayId:'BUSINESS-DAY-2026-10-06',businessDate:'2026-10-06',resetAt:'2026-10-06T21:00:00.000Z',
          revision:4,initialized:true,
          pools:[{
            poolId:'CAP01',name:'紫米',businessDayId:'BUSINESS-DAY-2026-10-06',businessDate:'2026-10-06',
            resetAt:'2026-10-06T21:00:00.000Z',revision:4,initialQuantity:150,usedQuantity:malformed?-1:20,
            remainingQuantity:130,boundProductIds:['P1'],consumptionByProduct:[{productId:'P1',quantity:20}],
            thirdPartyThreshold:0,ownPlatformThreshold:0,thirdPartyAccepting:true,ownPlatformAccepting:true,
            stoppedChannels:[],overrideRemaining:0,audit:[],
          }],
        })}));
      },
    };
    const authority=createMfpCanonicalOrderNativeAuthority({
      identity:()=>({storeId:'MF01',deviceId:'PAD-01',staffSessionRef:'SESSION-01'}),
    },environment(bridge));

    await expect(authority.readCapacity()).resolves.toMatchObject({
      schema:'mfp.runtime-capacity.read.v1',revision:4,
      pools:[{poolId:'CAP01',initialQuantity:150,usedQuantity:20,remainingQuantity:130}],
    });
    expect(posted[0]).toEqual({
      protocolVersion:1,type:'mfp.store-kernel.capacity.read.v1',requestId:'mfp-order-read-request-1',
      storeId:'MF01',deviceId:'PAD-01',staffSessionRef:'SESSION-01',
    });

    malformed=true;
    await expect(authority.readCapacity()).rejects.toThrow('MFP_RUNTIME_CAPACITY_READBACK_INVALID');
  });

  it('fails closed on cross-store list response instead of accepting another store identity',async()=>{
    let listener:(event:{data:unknown})=>void=()=>{};
    const bridge:MfpNativeBridge={
      addEventListener(_type,value){listener=value;},removeEventListener(){},
      postMessage(raw){
        const request=JSON.parse(raw);
        queueMicrotask(()=>listener({data:JSON.stringify({
          protocolVersion:1,type:'mfp.store-kernel.orders.list.result.v1',schema:'mfp.canonical-orders.list.v1',
          requestId:request.requestId,storeId:'MF02',readAt:'2026-10-04T10:01:00.000Z',orders:[],
        })}));
      },
    };
    const authority=createMfpCanonicalOrderNativeAuthority({
      identity:()=>({storeId:'MF01',deviceId:'PAD-01',staffSessionRef:'SESSION-01'}),
    },environment(bridge));
    await expect(authority.readOrders()).rejects.toThrow('MFP_ORDER_LIST_READBACK_INVALID');
  });
});
