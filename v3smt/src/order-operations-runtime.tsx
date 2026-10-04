import {useRef,useState} from 'react';
import {useQuery} from '@tanstack/react-query';

import type {MfpCheckoutRuntimeBinding} from './checkout-runtime.ts';
import {
  createMfpOrderOperationSession,
  openMfpSplitCheckout,
  validateMfpOrderOperationsReadModel,
  type MfpA5CheckoutEntry,
  type MfpCanonicalOrder,
  type MfpCanonicalOrderListReadPort,
  type MfpFormalOrderCheckoutPart,
  type MfpOrderOperation,
  type MfpOrderOperationsReadPort,
} from './order-operations-domain.ts';
import {
  MfpOperationsNavigation,
  MfpMoreWorkspace,
  MfpOrderOperationsWorkspace,
  MfpOrdersWorkspace,
  MfpSplitCheckoutPanel,
  type MfpAppPage,
  type MfpOperationalPage,
} from './order-operations-workspace.tsx';
import {MfpOrderingRuntime} from './ordering-runtime.tsx';
import type {MfpNormalizedOrderingIntent,MfpOrderingSurface} from './ordering-domain.ts';
import type {MfpSecurityPort} from './security-port.ts';
import type {MfpSyncCoordinator,MfpSyncProjectionStore} from './sync-port.ts';
import type {MfpTenderConfig} from './checkout-domain.ts';
import {createMfpPrintHardwareSession,type MfpPrintHardwareBinding,type MfpPrintHardwareSession} from './print-hardware-domain.ts';
import {MfpPrintHardwareRuntime,mfpPrintHardwareRuntimeBinding} from './print-hardware-runtime.tsx';
import {MfpExternalRuntime,mfpExternalRuntimeBinding,type MfpExternalProviderBinding} from './external-runtime.tsx';
import {MfpUnavailableState} from './operator-ui.tsx';
import {MfpCheckCenter} from './check-center.tsx';
import {createMfpCanonicalOrderNativeReadPort} from './order-operations-native-read.ts';

type OperationsBinding=Readonly<{
  orders:MfpCanonicalOrderListReadPort;
  authority:MfpOrderOperationsReadPort&Required<Pick<MfpOrderOperationsReadPort,'readOperations'>>;
  splitCheckout:MfpA5CheckoutEntry;
  tenders:readonly MfpTenderConfig[];
}>;

const unavailable=()=>Promise.reject(new Error('MFP_ORDER_OPERATIONS_BINDING_UNAVAILABLE'));
const nativeOrderRead=createMfpCanonicalOrderNativeReadPort({storeId:'MF01'});

export const mfpOrderOperationsRuntimeBinding:OperationsBinding=Object.freeze({
  orders:nativeOrderRead,
  authority:Object.freeze({readOrder:nativeOrderRead.readOrder,readOperations:unavailable}),
  splitCheckout:Object.freeze({openFormalOrderPart(){throw new Error('MFP_A5_SPLIT_CHECKOUT_BINDING_UNAVAILABLE');}}),
  tenders:Object.freeze([]),
});

const message=(error:unknown)=>error instanceof Error?error.message:'MFP_ORDER_OPERATION_UNAVAILABLE';

function MfpMoreRuntime({binding,onTool}:{binding:OperationsBinding;onTool:(tool:string)=>void}){
  const readback=useQuery({
    queryKey:['mfp','more-summary'],
    queryFn:async()=>validateMfpOrderOperationsReadModel(await binding.authority.readOperations()),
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
  const [splitOrder,setSplitOrder]=useState<MfpCanonicalOrder|null>(null);
  const sessions=useRef(new Map<string,ReturnType<typeof createMfpOrderOperationSession>>());
  const ordersReadback=useQuery({
    queryKey:['mfp','canonical-orders'],
    queryFn:()=>binding.orders.readOperations(),
    enabled:page==='ORDERS',
    refetchInterval:false,
    retry:false,
  });
  const readback=useQuery({
    queryKey:['mfp','order-operations'],
    queryFn:async()=>validateMfpOrderOperationsReadModel(await binding.authority.readOperations()),
    enabled:page!=='ORDERS',
    refetchInterval:false,
    retry:false,
  });

  const submit=async(operation:MfpOrderOperation)=>{
    const key=JSON.stringify(operation);
    let session=sessions.current.get(key);
    if(!session){
      // ponytail: 128 identities bound one open UI session; move to a shared registry only if that ceiling is observed.
      if(sessions.current.size>=128)sessions.current.delete(sessions.current.keys().next().value!);
      session=createMfpOrderOperationSession({
        storeId:ordersReadback.data?.storeId??readback.data?.storeId,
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
      if(page==='ORDERS')await ordersReadback.refetch();
      else await readback.refetch();
    }catch(error){setOperationStatus(`UNKNOWN · ${message(error)}`);}
  };

  const split=async(part:MfpFormalOrderCheckoutPart)=>{
    try{
      await Promise.resolve(openMfpSplitCheckout(binding.splitCheckout,part));
      setOperationStatus('SOURCE_VERIFIED · 已交由 A5 Checkout');
    }catch(error){setOperationStatus(`BLOCKED · ${message(error)}`);}
  };

  if(page==='ORDERS'){
    if(ordersReadback.isPending)return <section className="mfp-operations-state" aria-busy="true"><b>正在讀取正式訂單…</b><span>正在等候本機 Store Kernel 資料，請稍候。</span></section>;
    if(ordersReadback.error||!ordersReadback.data)return <MfpUnavailableState title="訂單尚未接駁" description="未能取得本機正式訂單。Browser 沒有 native binding 時會保持不可用，不會顯示假資料。" code={message(ordersReadback.error)} onRetry={()=>void ordersReadback.refetch()} onCheckConnection={onCheckConnection}/>;
    return <><section className="mfp-order-operations" data-order-operations-contract="CANONICAL_ORDER_READ_ONLY">
      <MfpOrdersWorkspace surface={surface} orders={ordersReadback.data.orders} readAt={ordersReadback.data.readAt} tenders={binding.tenders} onOperation={operation=>void submit(operation)} onSplit={setSplitOrder} printSession={printSession}/>
      {operationStatus?<output className="mfp-operation-status" aria-live="polite">{operationStatus}</output>:null}
    </section>{splitOrder?<MfpSplitCheckoutPanel order={splitOrder} onSubmit={part=>void split(part)} onClose={()=>setSplitOrder(null)}/>:null}</>;
  }
  if(readback.isPending)return <section className="mfp-operations-state" aria-busy="true"><b>正在讀取正式營運資料…</b><span>正在等候門店資料，請稍候。</span></section>;
  if(readback.error||!readback.data)return <MfpUnavailableState title={`${page==='DINING'?'堂食':page==='AVAILABILITY'?'售罄與產能':'營運資料'}尚未接駁`} description="未能取得門店資料。未接駁的 Dining / Availability / Capacity 不會由訂單資料推算或偽造。" code={message(readback.error)} onRetry={()=>void readback.refetch()} onCheckConnection={onCheckConnection}/>;
  return <MfpOrderOperationsWorkspace surface={surface} page={page} model={readback.data} tenders={binding.tenders} operationStatus={operationStatus} pendingDiningIntent={pendingDiningIntent} onOperation={operation=>void submit(operation)} onSplitCheckout={part=>void split(part)} onTool={tool=>{if(tool==='Print Devices')onOpenPrintHardware();else setOperationStatus(tool==='Day Close'||tool==='Reports'?'BLOCKED · 需要現有 A5 Money / Reporting runtime binding':'BLOCKED · 此工具會由後續 Stage 接駁');}} onReturnToOrdering={onReturnToOrdering} printSession={printSession}/>;
}

export function MfpApplicationRuntime({surface,security,sync,projectionStore,checkout,operations=mfpOrderOperationsRuntimeBinding,print=mfpPrintHardwareRuntimeBinding,external=mfpExternalRuntimeBinding}:{
  surface:MfpOrderingSurface;
  security:MfpSecurityPort;
  sync:MfpSyncCoordinator;
  projectionStore:MfpSyncProjectionStore;
  checkout:MfpCheckoutRuntimeBinding;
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
      <div hidden={page!=='ORDERING'}><MfpOrderingRuntime surface={surface} security={security} sync={sync} projectionStore={projectionStore} checkout={checkout} onCheckConnection={()=>setPage('CHECK_CENTER')} onDiningIntent={intent=>{setPendingDiningIntent(intent);setPage('DINING');}}/></div>
      {page==='PRINT_HARDWARE'?<MfpPrintHardwareRuntime surface={surface} session={printSession.current}/>:null}
      {page==='MORE'?<MfpMoreRuntime binding={operations} onTool={tool=>setPage(tool==='Availability'?'AVAILABILITY':tool==='Print Devices'?'PRINT_HARDWARE':['Check Center','Backup / Restore','Diagnostics','Admin Sync','Devices'].includes(tool)?'CHECK_CENTER':'MORE')}/>:null}
      {page==='CHECK_CENTER'?<MfpCheckCenter surface={surface}/>:null}
      {page!=='PENDING'&&page!=='ORDERING'&&page!=='PRINT_HARDWARE'&&page!=='MORE'&&page!=='CHECK_CENTER'?<MfpOrderOperationsRuntime surface={surface} page={page} security={security} binding={operations} pendingDiningIntent={pendingDiningIntent} onDiningAdmitted={()=>setPendingDiningIntent(null)} onReturnToOrdering={()=>setPage('ORDERING')} printSession={printSession.current} onOpenPrintHardware={()=>setPage('PRINT_HARDWARE')} onCheckConnection={()=>setPage('CHECK_CENTER')}/>:null}
    </div>
  </div>;
}
