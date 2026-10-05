import {useEffect,useState,useSyncExternalStore} from 'react';

import {selectMfpOrderingCatalog} from './ordering-selector.ts';
import {MfpOrderingWorkspace} from './ordering-workspace.tsx';
import type {MfpCatalogReadBinding,MfpCatalogReadSnapshot} from './catalog-read-binding.ts';
import type {MfpCheckoutRuntimeBinding} from './checkout-runtime.ts';
import type {MfpNormalizedOrderingIntent,MfpOrderingCatalog,MfpOrderingSurface} from './ordering-domain.ts';
import type {MfpSecurityPort} from './security-port.ts';
import type {MfpSyncCoordinator,MfpSyncProjectionStore} from './sync-port.ts';

export type MfpCatalogInvalidationSubscription=(refresh:()=>void)=>()=>void;
interface CatalogLifecycleEnvironment{
  addEventListener(type:'online'|'offline',listener:()=>void):void;
  removeEventListener(type:'online'|'offline',listener:()=>void):void;
  document:Pick<Document,'visibilityState'|'addEventListener'|'removeEventListener'>;
  navigator:Pick<Navigator,'onLine'>;
}

/** Event composition over the injected reader; invalidation never supplies catalog truth. */
export function startMfpCatalogReadLifecycle(
  binding:MfpCatalogReadBinding,
  environment:CatalogLifecycleEnvironment=window,
  subscribeInvalidation?:MfpCatalogInvalidationSubscription,
  onConnectivity?:(online:boolean)=>void,
){
  const refresh=()=>{if(environment.navigator.onLine)void binding.readCatalog().catch(()=>{});};
  const online=()=>{onConnectivity?.(true);refresh();};
  const offline=()=>onConnectivity?.(false);
  const resume=()=>{if(environment.document.visibilityState==='visible')refresh();};
  environment.addEventListener('online',online);
  environment.addEventListener('offline',offline);
  environment.document.addEventListener('visibilitychange',resume);
  const stopInvalidation=subscribeInvalidation?.(refresh);
  onConnectivity?.(environment.navigator.onLine);refresh();
  return()=>{
    stopInvalidation?.();
    environment.removeEventListener('online',online);
    environment.removeEventListener('offline',offline);
    environment.document.removeEventListener('visibilitychange',resume);
  };
}

const emptyReadSnapshot:MfpCatalogReadSnapshot=Object.freeze({catalog:null,reading:false,lastError:null});
const noSubscription=()=>()=>undefined;
const readEmptySnapshot=()=>emptyReadSnapshot;

export function MfpOrderingRuntime({surface,security,sync,projectionStore,checkout,catalogReadBinding,subscribeCatalogInvalidation,onDiningIntent,onCheckConnection}:{
  surface:MfpOrderingSurface;
  security:MfpSecurityPort;
  sync:MfpSyncCoordinator;
  projectionStore:MfpSyncProjectionStore;
  checkout:MfpCheckoutRuntimeBinding;
  catalogReadBinding?:MfpCatalogReadBinding;
  subscribeCatalogInvalidation?:MfpCatalogInvalidationSubscription;
  onDiningIntent?:(intent:MfpNormalizedOrderingIntent)=>void;
  onCheckConnection?:()=>void;
}){
  const syncSnapshot=useSyncExternalStore(sync.subscribe,sync.getSnapshot,sync.getSnapshot);
  const readSnapshot=useSyncExternalStore(catalogReadBinding?.subscribe??noSubscription,
    catalogReadBinding?.getSnapshot??readEmptySnapshot,catalogReadBinding?.getSnapshot??readEmptySnapshot);
  const [checkpointCatalog,setCheckpointCatalog]=useState<MfpOrderingCatalog|null>(null);
  const [online,setOnline]=useState(()=>typeof navigator==='undefined'||navigator.onLine!==false);
  useEffect(()=>{
    if(!catalogReadBinding)return;
    return startMfpCatalogReadLifecycle(catalogReadBinding,window,subscribeCatalogInvalidation,setOnline);
  },[catalogReadBinding,subscribeCatalogInvalidation]);
  useEffect(()=>{
    if(catalogReadBinding)return;
    let active=true;
    void projectionStore.readActive()
      .then(projection=>{if(active)setCheckpointCatalog(selectMfpOrderingCatalog(projection));})
      .catch(()=>{/* Keep the previous valid checkpoint catalog visible. */});
    return()=>{active=false;};
  },[projectionStore,syncSnapshot.appliedSeq,syncSnapshot.state,catalogReadBinding]);
  const catalog=catalogReadBinding?readSnapshot.catalog:checkpointCatalog;
  return <MfpOrderingWorkspace surface={surface} catalog={catalog} security={security} syncSnapshot={syncSnapshot} checkout={checkout}
    catalogReadStatus={catalogReadBinding?{reading:readSnapshot.reading,lastError:readSnapshot.lastError,offline:!online}:undefined}
    onCatalogRefresh={catalogReadBinding?()=>{void catalogReadBinding.readCatalog().catch(()=>{});}:undefined}
    onDiningIntent={onDiningIntent} onCheckConnection={onCheckConnection}/>;
}
