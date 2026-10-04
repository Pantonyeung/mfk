import {mfpRuntimeMode,type MfpNativeBridge} from './a9-runtime.ts';
import {
  validateMfpCanonicalOrder,
  validateMfpCanonicalOrdersReadModel,
  type MfpCanonicalOrder,
  type MfpCanonicalOrderListReadPort,
  type MfpCanonicalOrdersReadModel,
} from './order-operations-domain.ts';

type NativeEvent={data:unknown};
type NativeRecord=Readonly<Record<string,unknown>>;

interface OrderReadNativeEnvironment{
  readonly currentUrl:()=>URL;
  readonly bridge:()=>MfpNativeBridge|undefined;
  readonly listenWindow:(listener:(event:NativeEvent)=>void)=>(()=>void);
  readonly randomUUID:()=>string;
  readonly setTimer:(callback:()=>void,timeoutMs:number)=>unknown;
  readonly clearTimer:(timer:unknown)=>void;
}

function defaultEnvironment():OrderReadNativeEnvironment{
  return{
    currentUrl:()=>new URL(window.location.href),
    bridge:()=>window.moreFunNative,
    listenWindow(listener){
      window.addEventListener('message',listener as (event:MessageEvent)=>void);
      return()=>window.removeEventListener('message',listener as (event:MessageEvent)=>void);
    },
    randomUUID:()=>crypto.randomUUID(),
    setTimer:(callback,timeout)=>window.setTimeout(callback,timeout),
    clearTimer:timer=>window.clearTimeout(timer as number),
  };
}

function parseNative(data:unknown):NativeRecord|null{
  if(typeof data!=='string'||!data.trim())return null;
  try{
    const value=JSON.parse(data);
    return value&&typeof value==='object'&&!Array.isArray(value)?value as NativeRecord:null;
  }catch{return null;}
}

function requiredText(value:unknown,code:string,max=160){
  if(typeof value!=='string'||!value.trim()||value!==value.trim()||value.length>max)throw new Error(code);
  return value;
}

function stableCode(value:unknown,fallback:string){
  return typeof value==='string'&&/^[A-Z0-9_:-]{1,160}$/.test(value)?value:fallback;
}

export function createMfpCanonicalOrderNativeReadPort(
  input:Readonly<{storeId:string}>,
  environment?:Partial<OrderReadNativeEnvironment>,
  timeoutMs=7_000,
):MfpCanonicalOrderListReadPort{
  const storeId=requiredText(input.storeId,'MFP_ORDER_OPERATION_STORE_ID_INVALID');
  const env={...defaultEnvironment(),...environment};

  const request=(message:Readonly<Record<string,unknown>>,acceptResult:(value:NativeRecord)=>unknown):Promise<unknown>=>{
    if(mfpRuntimeMode(env.currentUrl())!=='ANDROID_RUNTIME')return Promise.reject(new Error('MFP_ORDER_OPERATIONS_NATIVE_UNAVAILABLE_PUBLIC'));
    const bridge=env.bridge();
    if(!bridge)return Promise.reject(new Error('MFP_NATIVE_BRIDGE_UNAVAILABLE'));
    const requestId=`mfp-order-read-${env.randomUUID()}`;
    return new Promise((resolve,reject)=>{
      let settled=false;
      let timer:unknown;
      const finish=(error:Error|null,value?:unknown)=>{
        if(settled)return;
        settled=true;
        env.clearTimer(timer);
        stopWindow();
        bridge.removeEventListener?.('message',onBridge);
        if(error)reject(error);else resolve(value);
      };
      const accept=(raw:unknown)=>{
        const value=parseNative(raw);
        if(!value||value.requestId!==requestId)return;
        if(value.status==='failed'||value.type==='carrier.error'||value.type==='mfp.store-kernel.formal.error.v1'){
          finish(new Error(stableCode(value.errorCode,'MFP_ORDER_OPERATIONS_NATIVE_READ_FAILED')));
          return;
        }
        try{
          const result=acceptResult(value);
          if(result!==undefined)finish(null,result);
        }catch{
          finish(new Error('MFP_ORDER_OPERATIONS_READBACK_INVALID'));
        }
      };
      const onWindow=(event:NativeEvent)=>accept(event.data);
      const onBridge=(event:NativeEvent)=>accept(event.data);
      const stopWindow=env.listenWindow(onWindow);
      bridge.addEventListener?.('message',onBridge);
      timer=env.setTimer(()=>finish(new Error('MFP_ORDER_OPERATIONS_NATIVE_READ_TIMEOUT')),timeoutMs);
      try{bridge.postMessage(JSON.stringify({...message,protocolVersion:1,requestId}));}
      catch{finish(new Error('MFP_NATIVE_BRIDGE_POST_FAILED'));}
    });
  };

  return Object.freeze({
    async readOperations(){
      return request({
        type:'mfp.order-operations.orders.read.request.v1',
        storeId,
      },value=>{
        if(value.type!=='mfp.order-operations.orders.read.result.v1'
          ||value.protocolVersion!==1
          ||value.schema!=='mfp.order-operations.orders.read.v1'
          ||value.storeId!==storeId)return undefined;
        return validateMfpCanonicalOrdersReadModel(structuredClone(value) as unknown as MfpCanonicalOrdersReadModel);
      }) as Promise<MfpCanonicalOrdersReadModel>;
    },
    async readOrder(orderId:string){
      const acceptedOrderId=requiredText(orderId,'MFP_ORDER_READBACK_INVALID',240);
      return request({
        type:'mfp.canonical-order.read.request.v1',
        storeId,
        orderId:acceptedOrderId,
      },value=>{
        if(value.type!=='mfp.canonical-order.read.result.v1'
          ||value.protocolVersion!==1
          ||value.schema!=='mfp.canonical-order.read.v1'
          ||value.storeId!==storeId
          ||value.orderId!==acceptedOrderId)return undefined;
        if(value.found===false)return null;
        if(value.found!==true||!value.order||typeof value.order!=='object'||Array.isArray(value.order)){
          throw new Error('MFP_ORDER_READBACK_INVALID');
        }
        const order=validateMfpCanonicalOrder(structuredClone(value.order) as MfpCanonicalOrder);
        if(order.orderId!==acceptedOrderId)throw new Error('MFP_ORDER_READBACK_INVALID');
        return order;
      }) as Promise<MfpCanonicalOrder|null>;
    },
  });
}
