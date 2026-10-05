import {useRef,useState} from 'react';
import {useQuery} from '@tanstack/react-query';

import type {MfpCheckoutRuntimeBinding} from './checkout-runtime.ts';
import {
  createMfpOrderOperationSession,
  openMfpSplitCheckout,
  validateMfpCanonicalOrdersReadModel,
  validateMfpOrderOperationsReadModel,
  type MfpA5CheckoutEntry,
  type MfpFormalOrderCheckoutPart,
  type MfpOrderOperation,
  type MfpOrderOperationsReadPort,
} from './order-operations-domain.ts';
import {
  MfpOperationsNavigation,
  MfpMoreWorkspace,
  MfpOrderOperationsWorkspace,
  MfpOrdersWorkspace,
  type MfpAppPage,
  type MfpOperationalPage,
} from './order-operations-workspace.tsx';
import {MfpOrderingRuntime,type MfpCatalogInvalidationSubscription} from './ordering-runtime.tsx';
import type {MfpCatalogReadBinding} from './catalog-read-binding.ts';
import type {MfpNormalizedOrderingIntent,MfpOrderingSurface} from './ordering-domain.ts';
import type {MfpSecurityPort} from './security-port.ts';
import type {MfpSyncCoordinator,MfpSyncProjectionStore} from './sync-port.ts';
import type {MfpTenderConfig} from './checkout-domain.ts';
import {createMfpPrintHardwareSession,type MfpPrintHardwareBinding,type MfpPrintHardwareSession} from './print-hardware-domain.ts';
import {MfpPrintHardwareRuntime,mfpPrintHardwareRuntimeBinding} from './print-hardware-runtime.tsx';
import {MfpExternalRuntime,mfpExternalRuntimeBinding,type MfpExternalProviderBinding} from './external-runtime.tsx';
import {MfpUnavailableState} from './operator-ui.tsx';
import {MfpCheckCenter} from './check-center.tsx';
import {createMfpCanonicalOrderNativeAuthority} from './formal-business-native-transport.ts';
import {mfpSecurityPort} from './security-runtime.ts';

type OperationsBinding=Readonly<{
  authority:MfpOrderOperationsReadPort&Required<Pick<MfpOrderOperationsReadPort,'readOrders'|'readOperations'>>;
  splitCheckout:MfpA5CheckoutEntry;
  tenders:readonly MfpTenderConfig[];
}>;

const unavailable=()=>Promise.reject(new Error('MFP_ORDER_OPERATIONS_BINDING_UNAVAILABLE'));

const nativeCanonicalOrderAuthority=createMfpCanonicalOrderNativeAuthority({
  identity(){
    const {device,session,sessionState}=mfpSecurityPort.getSnapshot();
    if(!device)throw new Error('MFP_DEVICE_IDENTITY_REQUIRED');
    if(sessionState!=='AUTHENTICATED'||!session)throw new Error('MFP_STAFF_SESSION_UNAUTHORIZED');
    return Object.freeze({
      storeId:device.storeId,
      deviceId:device.deviceId,
      staffSessionRef:session.staffSessionRef,
    });
  },
});

export const mfpOrderOperationsRuntimeBinding:OperationsBinding=Object.freeze({
  authority:Object.freeze({
    readOrder:nativeCanonicalOrderAuthority.readOrder,
    readOrders:nativeCanonicalOrderAuthority.readOrders,
    readOperations:unavailable,
  }),
  splitCheckout:Object.freeze({openFormalOrderPart(){throw new Error('MFP_A5_SPLIT_CHECKOUT_BINDING_UNAVAILABLE');}}),
  tenders:Object.freeze([]),
});

const message=(error:unknown)=>error instanceof Error?error.message:'MFP_ORDER_OPERATION_UNAVAILABLE';

function MfpMoreRuntime({binding,onTool}:{binding:OperationsBinding;onTool:(tool:string)=>void}){
  const readback=useQuery({
    queryKey:['mfp','more-summary'],
    queryFn:async()=>{
      if(!binding.authority.readOperations)throw new Error('MFP_ORDER_OPERATIONS_BINDING_UNAVAILABLE');
      return validateMfpOrderOperationsReadModel(await binding.authority.readOperations());
    },
    refetchInterval:false,retry:false,
  });
  return <MfpMoreWorkspace model={readback.data} onTool={onTool}/>;
}

function MfpOrderOperationsRuntime({surface,page,security,binding,pendingDiningIntent,onDiningAdmitted,onReturnToOrdering,printSession,onOpenPrintHardware,onCheckConnection}:{
  surface:MfpOrderingSurface;
  page:MfpOperationalPage;
  security:MfpSecurityPort;
  binding:OperationsBinding;
  pendingDiningIntent:MfpNormalizedOrderingIntent|null;
  onDiningAdmitted:()=>void;
  onReturnToOrdering:()=>void;
  printSession:MfpPrintHardwareSession;
  onOpenPrintHardware:()=>void;
  onCheckConnection:()=>void;
}){
  const [operationStatus,setOperationStatus]=useState('');
  const sessions=useRef(new Map<string,ReturnType<typeof createMfpOrderOperationSession>>());
  const readback=useQuery({
    queryKey:['mfp',page==='ORDERS'?'canonical-orders':'order-operations'],
    queryFn:async()=>{
      if(page==='ORDERS')return validateMfpCanonicalOrdersReadModel(await binding.authority.readOrders());
      if(!binding.authority.readOperations)throw new Error('MFP_ORDER_OPERATIONS_BINDING_UNAVAILABLE');
      return validateMfpOrderOperationsReadModel(await binding.authority.readOperations());
    },
    refetchInterval:false,
  });

  const submit=async(operation:MfpOrderOperation)=>{
    const key=JSON.stringify(operation);
    let session=sessions.current.get(key);
    if(!session){
      // ponytail: 128 identities bound one open UI session; move to a shared registry only if that ceiling is observed.
      if(sessions.current.size>=128)sessions.current.delete(sessions.current.keys().next().value!);
      session=createMfpOrderOperationSession({
        storeId:readback.data?.storeId,
        operation,
        operationId:`MFP-A6-${crypto.randomUUID()}`,
        security,
        authority:binding.authority,
      });
      sessions.current.set(key,session);
    }
    setOperationStatus('UNKNOWN · 正在向 Store Kernel 查核');
    try{
      const outcome=await session.submit();
      if(outcome.state==='COMMITTED'){
        setOperationStatus('SOURCE_VERIFIED · 正式操作已由 canonical readback 確認');
        if(operation.kind==='CANCEL'&&outcome.order?.cancelNoticeIntent==='CANCEL_NOTICE_REQUIRED'){
          void printSession.ensureCancelNotice(operation.orderId,`MFP-A7-CANCEL-${operation.orderId}-${outcome.order.revision}`)
            .then(()=>setOperationStatus('SOURCE_VERIFIED · 正式操作已確認 · Cancel Notice 已提交'))
            .catch(error=>setOperationStatus(`SOURCE_VERIFIED · 正式操作已確認 · PRINT ATTENTION · ${message(error)}`));
        }
        if(operation.kind==='ADMIT_DINING_ORDER')onDiningAdmitted();
      }
      else if(outcome.state==='REJECTED')setOperationStatus(`REJECTED · ${outcome.result.rejectionCode}`);
      else setOperationStatus('UNKNOWN · 未能確認結果，重試會先做 readback');
      await readback.refetch();
    }catch(error){setOperationStatus(`UNKNOWN · ${message(error)}`);}
  };

  const split=async(part:MfpFormalOrderCheckoutPart)=>{
    try{
      await Promise.resolve(openMfpSplitCheckout(binding.splitCheckout,part));
      setOperationStatus('SOURCE_VERIFIED · 已交由 A5 Checkout');
    }catch(error){setOperationStatus(`BLOCKED · ${message(error)}`);}
  };

  if(readback.isPending)return <section className="mfp-operations-state" aria-busy="true"><b>正在讀取正式訂單…</b><span>正在等候門店資料，請稍候。</span></section>;
  if(readback.error||!readback.data)return <MfpUnavailableState title={`${page==='DINING'?'堂食':page==='AVAILABILITY'?'售罄與產能':'訂單'}尚未接駁`} description="未能取得門店資料。請檢查連線，接駁後再重新讀取。" code={message(readback.error)} onRetry={()=>void readback.refetch()} onCheckConnection={onCheckConnection}/>;
  if(page==='ORDERS'){
    if(readback.data.schema!=='mfp.canonical-orders.list.v1')return <MfpUnavailableState title="訂單尚未接駁" description="正式訂單讀取格式不符。" code="MFP_ORDER_LIST_READBACK_INVALID" onRetry={()=>void readback.refetch()} onCheckConnection={onCheckConnection}/>;
    return <><MfpOrdersWorkspace surface={surface} model={readback.data} tenders={binding.tenders} onOperation={operation=>void submit(operation)} onSplit={()=>setOperationStatus('BLOCKED · 分單付款需要完整門店操作讀取')} printSession={printSession}/>{operationStatus?<output className="mfp-operation-status" aria-live="polite">{operationStatus}</output>:null}</>;
  }
  if(readback.data.schema!=='mfp.order-operations.read.v1')return <MfpUnavailableState title="門店操作尚未接駁" description="門店操作讀取格式不符。" code="MFP_ORDER_OPERATIONS_READBACK_INVALID" onRetry={()=>void readback.refetch()} onCheckConnection={onCheckConnection}/>;
  return <MfpOrderOperationsWorkspace surface={surface} page={page} model={readback.data} tenders={binding.tenders} operationStatus={operationStatus} pendingDiningIntent={pendingDiningIntent} onOperation={operation=>void submit(operation)} onSplitCheckout={part=>void split(part)} onTool={tool=>{if(tool==='Print Devices')onOpenPrintHardware();else setOperationStatus(tool==='Day Close'||tool==='Reports'?'BLOCKED · 需要現有 A5 Money / Reporting runtime binding':'BLOCKED · 此工具會由後續 Stage 接駁');}} onReturnToOrdering={onReturnToOrdering} printSession={printSession}/>;
}

export function MfpApplicationRuntime({surface,security,sync,projectionStore,checkout,catalogReadBinding,subscribeCatalogInvalidation,operations=mfpOrderOperationsRuntimeBinding,print=mfpPrintHardwareRuntimeBinding,external=mfpExternalRuntimeBinding}:{
  surface:MfpOrderingSurface;
  security:MfpSecurityPort;
  sync:MfpSyncCoordinator;
  projectionStore:MfpSyncProjectionStore;
  checkout:MfpCheckoutRuntimeBinding;
  catalogReadBinding?:MfpCatalogReadBinding;
  subscribeCatalogInvalidation?:MfpCatalogInvalidationSubscription;
  operations?:OperationsBinding;
  print?:MfpPrintHardwareBinding;
  external?:MfpExternalProviderBinding;
}){
  const [page,setPage]=useState<MfpAppPage>('ORDERING');
  const [pendingDiningIntent,setPendingDiningIntent]=useState<MfpNormalizedOrderingIntent|null>(null);
  const printSession=useRef<MfpPrintHardwareSession|null>(null);
  if(!printSession.current)printSession.current=createMfpPrintHardwareSession(print);
  return <div className="mfp-application-runtime">
    <MfpOperationsNavigation surface={surface} active={page} onNavigate={setPage}/>
    <div className="mfp-application-workspace">
      <div hidden={page!=='PENDING'}><MfpExternalRuntime surface={surface} security={security} authority={operations.authority} binding={external} onCheckConnection={()=>setPage('CHECK_CENTER')}/></div>
      <div hidden={page!=='ORDERING'}><MfpOrderingRuntime surface={surface} security={security} sync={sync} projectionStore={projectionStore} checkout={checkout} catalogReadBinding={catalogReadBinding} subscribeCatalogInvalidation={subscribeCatalogInvalidation} onCheckConnection={()=>setPage('CHECK_CENTER')} onDiningIntent={intent=>{setPendingDiningIntent(intent);setPage('DINING');}}/></div>
      {page==='PRINT_HARDWARE'?<MfpPrintHardwareRuntime surface={surface} session={printSession.current}/>:null}
      {page==='MORE'?<MfpMoreRuntime binding={operations} onTool={tool=>setPage(tool==='Availability'?'AVAILABILITY':tool==='Print Devices'?'PRINT_HARDWARE':['Check Center','Backup / Restore','Diagnostics','Admin Sync','Devices'].includes(tool)?'CHECK_CENTER':'MORE')}/>:null}
      {page==='CHECK_CENTER'?<MfpCheckCenter surface={surface}/>:null}
      {page!=='PENDING'&&page!=='ORDERING'&&page!=='PRINT_HARDWARE'&&page!=='MORE'&&page!=='CHECK_CENTER'?<MfpOrderOperationsRuntime surface={surface} page={page} security={security} binding={operations} pendingDiningIntent={pendingDiningIntent} onDiningAdmitted={()=>setPendingDiningIntent(null)} onReturnToOrdering={()=>setPage('ORDERING')} printSession={printSession.current} onOpenPrintHardware={()=>setPage('PRINT_HARDWARE')} onCheckConnection={()=>setPage('CHECK_CENTER')}/>:null}
    </div>
  </div>;
}
