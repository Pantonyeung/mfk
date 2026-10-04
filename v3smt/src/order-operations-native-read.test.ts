import {describe,expect,it,vi} from 'vitest';

import type {MfpNativeBridge} from './a9-runtime.ts';
import {createMfpCanonicalOrderNativeReadPort} from './order-operations-native-read.ts';

const candidate='runtime-candidate-mfk-fe88992ed91b';
const runtimeUrl=()=>new URL(`https://appassets.androidplatform.net/runtime/index.html?releaseId=${candidate}&runtimeVersion=${candidate}&runtimeChannel=candidate`);
const order=(orderId='ORDER-1')=>({
  orderId,displayNumber:'001',source:'WALK_IN',createdAt:'2026-10-04T10:00:00.000Z',revision:3,
  lifecycleState:'ACTIVE',fulfillmentState:'IN_PROGRESS',effectiveTenderId:'CASH',
  recognizedAmountMinor:5000,outstandingAmountMinor:0,serviceMode:'TAKEAWAY',
  items:[{lineId:'LINE-1',productId:'P1',name:'紫米飯團',quantity:1,unitMinor:5000,options:['少飯']}],
  adjustments:[],
});

function environment(bridge:MfpNativeBridge){
  return{
    currentUrl:runtimeUrl,
    bridge:()=>bridge,
    listenWindow:()=>()=>undefined,
    randomUUID:()=> 'request-1',
    setTimer:(callback:()=>void)=>setTimeout(callback,1000),
    clearTimer:(timer:unknown)=>clearTimeout(timer as ReturnType<typeof setTimeout>),
  };
}

describe('MFP canonical Store Kernel order native reads',()=>{
  it('reads a deterministic canonical list and exact detail through native only',async()=>{
    let listener:(event:{data:unknown})=>void=()=>{};
    const posted:string[]=[];
    const bridge:MfpNativeBridge={
      addEventListener(_type,value){listener=value;},
      removeEventListener(){},
      postMessage(raw){
        posted.push(raw);
        const request=JSON.parse(raw);
        queueMicrotask(()=>listener({data:JSON.stringify(
          request.type==='mfp.order-operations.orders.read.request.v1'
            ?{protocolVersion:1,type:'mfp.order-operations.orders.read.result.v1',schema:'mfp.order-operations.orders.read.v1',requestId:request.requestId,storeId:'MF01',readAt:'2026-10-04T10:01:00.000Z',orders:[order('ORDER-2'),order('ORDER-1')]}
            :{protocolVersion:1,type:'mfp.canonical-order.read.result.v1',schema:'mfp.canonical-order.read.v1',requestId:request.requestId,storeId:'MF01',orderId:'ORDER-1',found:true,order:order('ORDER-1')}
        )}));
      },
    };
    const port=createMfpCanonicalOrderNativeReadPort({storeId:'MF01'},environment(bridge));

    await expect(port.readOperations()).resolves.toMatchObject({storeId:'MF01',orders:[{orderId:'ORDER-2'},{orderId:'ORDER-1'}]});
    await expect(port.readOrder('ORDER-1')).resolves.toMatchObject({orderId:'ORDER-1',recognizedAmountMinor:5000});
    expect(JSON.parse(posted[0]!)).toEqual({
      protocolVersion:1,type:'mfp.order-operations.orders.read.request.v1',requestId:'mfp-order-read-request-1',storeId:'MF01',
    });
    expect(JSON.parse(posted[1]!)).toEqual({
      protocolVersion:1,type:'mfp.canonical-order.read.request.v1',requestId:'mfp-order-read-request-1',storeId:'MF01',orderId:'ORDER-1',
    });
  });

  it('remounting the native read port reads the same canonical identity without local reconstruction',async()=>{
    let listener:(event:{data:unknown})=>void=()=>{};
    const bridge:MfpNativeBridge={
      addEventListener(_type,value){listener=value;},
      removeEventListener(){},
      postMessage(raw){
        const request=JSON.parse(raw);
        queueMicrotask(()=>listener({data:JSON.stringify({
          protocolVersion:1,type:'mfp.canonical-order.read.result.v1',schema:'mfp.canonical-order.read.v1',
          requestId:request.requestId,storeId:'MF01',orderId:'ORDER-1',found:true,order:order('ORDER-1'),
        })}));
      },
    };
    const first=createMfpCanonicalOrderNativeReadPort({storeId:'MF01'},environment(bridge));
    const remounted=createMfpCanonicalOrderNativeReadPort({storeId:'MF01'},environment(bridge));

    await expect(first.readOrder('ORDER-1')).resolves.toMatchObject({orderId:'ORDER-1',revision:3});
    await expect(remounted.readOrder('ORDER-1')).resolves.toMatchObject({orderId:'ORDER-1',revision:3});
  });

  it('is honestly unavailable in a public browser and never posts a native request',async()=>{
    const bridge={postMessage:vi.fn()};
    const port=createMfpCanonicalOrderNativeReadPort(
      {storeId:'MF01'},
      {...environment(bridge),currentUrl:()=>new URL('https://mfp.example.com/')},
    );

    await expect(port.readOperations()).rejects.toThrow('MFP_ORDER_OPERATIONS_NATIVE_UNAVAILABLE_PUBLIC');
    await expect(port.readOrder('ORDER-1')).rejects.toThrow('MFP_ORDER_OPERATIONS_NATIVE_UNAVAILABLE_PUBLIC');
    expect(bridge.postMessage).not.toHaveBeenCalled();
  });

  it('rejects malformed or cross-store native readback instead of fabricating rows',async()=>{
    let listener:(event:{data:unknown})=>void=()=>{};
    const bridge:MfpNativeBridge={
      addEventListener(_type,value){listener=value;},
      removeEventListener(){},
      postMessage(raw){
        const request=JSON.parse(raw);
        queueMicrotask(()=>listener({data:JSON.stringify({
          protocolVersion:1,type:'mfp.order-operations.orders.read.result.v1',schema:'mfp.order-operations.orders.read.v1',
          requestId:request.requestId,storeId:'OTHER',readAt:'2026-10-04T10:01:00.000Z',orders:[],
        })}));
      },
    };
    const port=createMfpCanonicalOrderNativeReadPort({storeId:'MF01'},environment(bridge));
    await expect(port.readOperations()).rejects.toThrow('MFP_ORDER_OPERATIONS_NATIVE_READ_TIMEOUT');
  });
});
