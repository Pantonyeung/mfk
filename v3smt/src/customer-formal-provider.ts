import type {MfkCustomerOrderIntent,CustomerCloudCartLine} from '../../contracts/customer-cloud-v1.ts';
import type {MfpCustomerExternalIntent,MfpExternalAdapterAction} from './external-domain.ts';
import type {MfpExternalProviderBinding} from './external-runtime.ts';

const ENDPOINT='https://admin.morefunos.com';
const STORE_ID='MF01';

type DeviceIdentity=()=>string|null;

function requiredDevice(deviceId:DeviceIdentity){
  const value=deviceId();
  if(!value)throw new Error('MFP_CUSTOMER_FORMAL_DEVICE_REQUIRED');
  return value;
}
async function jsonFetch(path:string,deviceId:DeviceIdentity,init?:RequestInit){
  const url=new URL(ENDPOINT+path);
  url.searchParams.set('storeId',STORE_ID);
  url.searchParams.set('deviceId',requiredDevice(deviceId));
  const response=await fetch(url.toString(),{cache:'no-store',...init,headers:{'content-type':'application/json',...(init?.headers??{})}});
  const body=await response.json().catch(()=>({})) as Record<string,unknown>;
  if(!response.ok)throw new Error(String(body.code||`MFP_CUSTOMER_FORMAL_HTTP_${response.status}`));
  return body;
}
function optionSelections(line:CustomerCloudCartLine){
  if(Array.isArray(line.optionSelections))return line.optionSelections.map(row=>Object.freeze({
    optionSetId:row.optionSetId,optionIds:Object.freeze([...row.optionIds]),
  }));
  const grouped=new Map<string,string[]>();
  for(const selected of line.selections??[]){
    const ids=grouped.get(selected.optionGroupId)??[];
    ids.push(selected.optionId);grouped.set(selected.optionGroupId,ids);
  }
  return [...grouped].map(([optionSetId,optionIds])=>Object.freeze({optionSetId,optionIds:Object.freeze([...new Set(optionIds)])}));
}
export function customerCloudIntentToFormalDraft(intent:MfkCustomerOrderIntent){
  return Object.freeze({
    schema:'mfp.ordering.intent.draft.v1',
    draftOnly:true,
    checkoutReady:true,
    pricing:'LOCAL_PREVIEW_FROM_PUBLISHED_FACTS',
    serviceMode:'takeaway',
    lines:Object.freeze(intent.cart.map(line=>{
      const base={
        cartLineId:line.lineId,
        quantity:line.quantity,
        serviceMode:'takeaway',
        ...(line.note?.trim()?{note:line.note.trim()}:{}),
      };
      if(line.combo){
        return Object.freeze({...base,kind:'COMBO',comboId:line.combo.comboId,optionSelections:Object.freeze([]),
          comboSelections:Object.freeze(line.combo.selections.map(selected=>Object.freeze({
            poolId:selected.poolId,groupId:selected.groupId,subPoolId:selected.subPoolId,choiceId:selected.choiceId,
            choiceType:selected.choiceType,...(selected.productId?{productId:selected.productId}:{}),
            ...(selected.optionSelections?{optionSelections:Object.freeze(selected.optionSelections.map(row=>Object.freeze({
              optionSetId:row.optionSetId,optionIds:Object.freeze([...row.optionIds]),
            })))}:{}),
          }))),
        });
      }
      return Object.freeze({...base,kind:'PRODUCT',productId:line.productId,
        optionSelections:Object.freeze(optionSelections(line)),comboSelections:Object.freeze([]),
      });
    })),
  });
}
function externalIntent(intent:MfkCustomerOrderIntent):MfpCustomerExternalIntent{
  const productIds=new Set<string>();
  let itemCount=0,preview=0,previewReady=true;
  for(const line of intent.cart){
    productIds.add(line.productId);itemCount+=line.quantity;
    if(Number.isSafeInteger(Number(line.publishedUnitPriceMinor))&&Number(line.publishedUnitPriceMinor)>=0)preview+=Number(line.publishedUnitPriceMinor)*line.quantity;
    else previewReady=false;
    for(const child of line.combo?.selections??[])if(child.productId)productIds.add(child.productId);
  }
  return Object.freeze({
    kind:'CUSTOMER' as const,revision:intent.menuRevision,itemCount,status:'PENDING' as const,attentionCode:null,canonicalOrderId:null,
    productIds:Object.freeze([...productIds]),submissionId:intent.submissionId,idempotencyKey:intent.idempotencyKey,
    customerDisplayName:intent.checkout.name,phone:intent.checkout.phone,previewAmountMinor:previewReady?preview:null,
    serviceMode:'TAKEAWAY' as const,paymentMethod:intent.checkout.paymentMethod??'PAY_AT_STORE',
    paymentChannelId:intent.checkout.paymentChannelId??null,paymentEvidenceRef:intent.checkout.paymentEvidenceRef??null,
    evidenceReview:intent.checkout.paymentMethod==='ELECTRONIC'?'UNREVIEWED' as const:'NOT_REQUIRED' as const,
    createdAt:intent.createdAt,
    items:Object.freeze(intent.cart.map(line=>Object.freeze({lineId:line.lineId,name:line.productName,quantity:line.quantity,
      ...(Number.isSafeInteger(Number(line.publishedUnitPriceMinor))?{previewUnitMinor:Number(line.publishedUnitPriceMinor)}:{})}))),
    formalIntent:customerCloudIntentToFormalDraft(intent),
  });
}

export function createMfpCustomerFormalProviderBinding(input:{deviceId:DeviceIdentity}):MfpExternalProviderBinding{
  return Object.freeze({
    transport:Object.freeze({
      async readExternal(){
        const [pending,snapshot]=await Promise.all([
          jsonFetch('/api/customer/smt/orders/pending',input.deviceId),
          jsonFetch('/api/customer/snapshot',input.deviceId),
        ]);
        const orders=Array.isArray(pending.orders)?pending.orders:[];
        const customer=orders.filter(row=>row&&typeof row==='object'&&!Array.isArray(row)&&(row as Record<string,unknown>).bridgeKind==='CUSTOMER')
          .map(row=>externalIntent(row as unknown as MfkCustomerOrderIntent));
        const menu=snapshot.menu&&typeof snapshot.menu==='object'&&!Array.isArray(snapshot.menu)?snapshot.menu as Record<string,unknown>:{};
        const store=snapshot.store&&typeof snapshot.store==='object'&&!Array.isArray(snapshot.store)?snapshot.store as Record<string,unknown>:{};
        const revision=typeof menu.revision==='string'||typeof menu.revision==='number'?menu.revision:'CUSTOMER-UNPUBLISHED';
        const open=store.channelAvailable===true;
        const now=new Date().toISOString();
        return Object.freeze({
          schema:'mfp.external.read.v1' as const,storeId:STORE_ID,revision,readAt:now,
          customer:Object.freeze({
            intents:Object.freeze(customer),confirmations:Object.freeze([]),
            acceptance:Object.freeze({revision,mode:open?'OPEN' as const:'IMMEDIATE_STOP' as const,acceptingNew:open,cutoffAt:null,message:typeof store.notice==='string'?store.notice:null}),
          }),
          keeta:Object.freeze({intents:Object.freeze([]),lifecycleEvents:Object.freeze([]),afterSales:Object.freeze([])}),
          health:Object.freeze({
            customer:Object.freeze({state:'READY' as const,code:null,observedAt:now}),
            keeta:Object.freeze({state:'BLOCKED' as const,code:'MFP_KEETA_BINDING_UNCHANGED',observedAt:now}),
          }),
        });
      },
      connectDoorbell(callbacks:{onDoorbell:(event:Readonly<{type:string;payload?:unknown}>)=>void;onOffline:()=>void}){
        const deviceId=requiredDevice(input.deviceId);
        const url=new URL('wss://admin.morefunos.com/api/admin-sync/events');
        url.searchParams.set('storeId',STORE_ID);url.searchParams.set('deviceId',deviceId);
        const presenceUrl=new URL('wss://admin.morefunos.com/api/customer/smt/presence');
        presenceUrl.searchParams.set('storeId',STORE_ID);presenceUrl.searchParams.set('deviceId',deviceId);
        const socket=new WebSocket(url.toString());
        let presence:WebSocket|null=null;
        let stopped=false;
        const closeSocket=(target:WebSocket|null)=>{if(!target)return;try{target.close();}catch{}};
        const markOffline=()=>{
          if(stopped)return;
          stopped=true;
          closeSocket(presence);
          closeSocket(socket);
          callbacks.onOffline();
        };
        socket.addEventListener('open',()=>{
          if(stopped||presence)return;
          presence=new WebSocket(presenceUrl.toString());
          presence.addEventListener('close',markOffline);
          presence.addEventListener('error',markOffline);
        });
        socket.addEventListener('message',event=>{
          try{const row=JSON.parse(String(event.data)) as Record<string,unknown>;if(row.type==='CUSTOMER_ORDER_AVAILABLE')callbacks.onDoorbell({type:'CUSTOMER_ORDER_AVAILABLE',payload:row});}catch{}
        });
        socket.addEventListener('close',markOffline);
        socket.addEventListener('error',markOffline);
        return()=>{if(stopped)return;stopped=true;closeSocket(presence);closeSocket(socket);};
      },
    }),
    adapter:Object.freeze({
      async submitExternalAction(action:MfpExternalAdapterAction){
        if(action.kind!=='ACK_ACCEPTED'||action.externalKind!=='CUSTOMER'){
          return Object.freeze({state:'ATTENTION' as const,code:'MFP_CUSTOMER_ADAPTER_ACTION_UNBOUND'});
        }
        if(!action.submissionId||!action.idempotencyKey||!action.canonicalDisplay||!action.committedAt||!Number.isSafeInteger(action.totalMinor)){
          return Object.freeze({state:'ATTENTION' as const,code:'MFP_CUSTOMER_ACK_FACTS_INCOMPLETE'});
        }
        await jsonFetch('/api/customer/smt/orders/ack',input.deviceId,{
          method:'POST',
          body:JSON.stringify({submissionId:action.submissionId,idempotencyKey:action.idempotencyKey,state:'CONFIRMED',
            canonicalOrderId:action.canonicalOrderId,canonicalDisplay:action.canonicalDisplay,committedAt:action.committedAt,totalMinor:action.totalMinor}),
        });
        return Object.freeze({state:'ACKNOWLEDGED' as const});
      },
    }),
  });
}
