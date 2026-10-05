import {renderToStaticMarkup} from 'react-dom/server';
import {describe,expect,it} from 'vitest';
import {projectPublishedMfpCatalog} from './admin-catalog-adapter.ts';
import {createMfpCatalogReadBinding} from './catalog-read-binding.ts';
import {createMfpOrderingDomain,mfpComboGroupKey,mfpOrderingSourceKey,mfpSelectedComboChoices,type MfpOrderingCatalog,type MfpOrderingDraft} from './ordering-domain.ts';
import {presentMfpCart} from './ordering-owner-closure.ts';
import {ComboEditor,MfpOrderingWorkspace} from './ordering-workspace.tsx';
import {MfpOrderingRuntime,startMfpCatalogReadLifecycle} from './ordering-runtime.tsx';
import type {MfpCheckoutRuntimeBinding} from './checkout-runtime.ts';
import type {MfpSecurityPort} from './security-port.ts';
import type {MfpSyncCoordinator,MfpSyncProjectionStore,MfpSyncSnapshot} from './sync-port.ts';

function publication(revision=7){
  return {schema:'MFK_ADMIN_BROWSER_ACTIVE_READBACK_V1',storeId:'MF01',revision,sourceRevision:revision,
    publishedAt:`2026-10-05T15:0${revision-7}:00.000Z`,adminFingerprint:`admin-${revision}`,fingerprint:`source-${revision}`,sourceFingerprint:`source-${revision}`,
    snapshot:{storeSettings:{currency:'HKD'},catalog:{
      categories:[{id:'food',name:'Food',active:true,position:0}],
      products:[{id:'drink',categoryId:'food',name:'Drink',active:true,basePrice:'90.00',modifierGroupIds:['milk'],takeawaySurchargeEnabled:true,takeawayAdjustment:'2.00'}],
      combos:[{id:'meal',name:'Meal',active:true,basePrice:'50.00',takeawaySurchargeEnabled:false,takeawayAdjustment:'0.00',mainPoolId:'main',addonPoolIds:['addon']}],
      comboPools:['main','addon'].map(id=>({id,name:id,kind:id==='main'?'MAIN_COURSE':'ADDON',...(id==='addon'?{addonKind:'DRINK'}:{}),active:true,groups:[{
        id:'g',name:id,required:true,min:1,max:1,position:0,
        bands:[{id:'b',name:'Band',active:true,priceStatus:'READY',priceAdjustment:'2.00',position:0}],
        choices:[{id:'choice',choiceType:'PRODUCT',productId:'drink',bandId:'b',label:'Drink',active:true,priceStatus:'READY',priceAdjustment:'1.00',position:0}],
      }]})),
    },optionCenter:{sets:[{id:'milk',name:'Milk',active:true,required:true,selection:'SINGLE',min:1,max:1,allowQuantities:false,options:[
      {id:'oat',name:'Oat',active:true,priceAdjustment:'2.00',position:0},
      {id:'soy',name:'Soy',active:true,priceAdjustment:'3.00',position:1},
    ]}],productLinks:[{productId:'drink',setId:'milk',defaultOptionIds:['oat']}]}}};
}
const comboInput={cartLineId:'L',comboId:'meal',quantity:2,comboSelections:{
  [mfpComboGroupKey('main','g')]:[{subPoolId:'b',choiceId:'choice',optionSelections:{milk:['soy']}}],
  [mfpComboGroupKey('addon','g')]:[{subPoolId:'b',choiceId:'choice'}],
}};
const security={getSnapshot:()=>({device:null,session:null,sessionState:'UNAUTHORIZED'})} as MfpSecurityPort;
const syncSnapshot:MfpSyncSnapshot={connection:'CONNECTED',state:'READY',headSeq:999,appliedSeq:999,lkgAvailable:true,lastDoorbellAt:null,lastHeadReadAt:null,lastAppliedAt:null,lastAckAt:null,lastError:null};
const sync:MfpSyncCoordinator={getSnapshot:()=>syncSnapshot,subscribe:()=>()=>undefined,
  restore:async()=>undefined,startup:async()=>undefined,webSocketOpened:async()=>undefined,doorbellReceived:async()=>undefined,
  networkOnline:async()=>undefined,resumed:async()=>undefined,manualCatchUp:async()=>undefined,networkOffline:()=>undefined,connectDoorbell:()=>()=>undefined};
const projectionStore:MfpSyncProjectionStore={readActive:async()=>null,commitAtomically:async()=>undefined};
const checkout:MfpCheckoutRuntimeBinding={tenders:[],authority:{validateCheckout:async()=>{throw new Error('FORMAL_CHECKOUT_NOT_BOUND_IN_CATALOG_FIXTURE');}}};

describe('reviewed Admin catalog in the current MFP ordering path',()=>{
  it('preserves published provenance, scoped child defaults/overrides and ordinary item options',async()=>{
    const catalog:MfpOrderingCatalog=await projectPublishedMfpCatalog(publication(),'MF01');
    const domain=createMfpOrderingDomain(catalog);
    const draft=domain.addCombo(domain.createDraft('dine-in'),comboInput);
    expect(domain.normalize(draft).previewSubtotalMinor).toBe(12200);
    expect(draft.lines[0]?.comboSelections.map(child=>[child.poolId,child.productId,child.optionSelections])).toEqual([
      ['main','drink',[{optionSetId:'milk',optionIds:['soy']}]],['addon','drink',[{optionSetId:'milk',optionIds:['oat']}]],
    ]);
    expect(draft.lines[0]?.sourceProjection).toEqual(catalog.source);
    expect(draft.lines[0]?.sourceProjection).not.toHaveProperty('appliedSeq');
    expect(draft.lines[0]?.sourceProjection).not.toHaveProperty('projectionHash');
    const edited=domain.editCombo(domain.setQuantity(draft,'L',3),{...comboInput,quantity:3,comboSelections:mfpSelectedComboChoices(draft.lines[0])});
    expect(domain.normalize(edited).previewSubtotalMinor).toBe(18300);
    expect(domain.setServiceMode(edited,'takeaway').lines[0]?.comboSelections).toEqual(draft.lines[0]?.comboSelections);
    const ordinary=domain.addProduct(domain.createDraft('dine-in'),{cartLineId:'P',productId:'drink',quantity:1,optionSelections:domain.defaultProductSelection('drink')});
    expect(ordinary.lines[0]?.previewUnitMinor).toBe(9200);
    const empty=domain.addCombo(domain.createDraft('dine-in'),{...comboInput,comboSelections:{...comboInput.comboSelections,
      [mfpComboGroupKey('main','g')]:[{subPoolId:'b',choiceId:'choice',optionSelections:{milk:[]}}]}},{allowIncomplete:true});
    expect(domain.normalize(empty).checkoutReady).toBe(false);
    expect(mfpSelectedComboChoices(empty.lines[0])[mfpComboGroupKey('main','g')]?.[0]?.optionSelections).toEqual({milk:[]});
    expect(renderToStaticMarkup(<ComboEditor domain={domain} draft={draft} comboId="meal" line={draft.lines[0]} canDraft onSave={()=>{}} onClose={()=>{}}/>).match(/mfp-combo-child-options/g)).toHaveLength(2);
  });

  it('keeps conservative draft revalidation on a new publication without losing child selections',async()=>{
    const before=await projectPublishedMfpCatalog(publication(),'MF01'),after=await projectPublishedMfpCatalog(publication(8),'MF01');
    const domain=createMfpOrderingDomain(before),draft=domain.addCombo(domain.createDraft('dine-in'),comboInput);
    expect(mfpOrderingSourceKey(before.source)).not.toBe(mfpOrderingSourceKey(after.source));
    const updated=domain.reconcile(draft,after);
    expect(updated.lines[0]?.state).toBe('REVALIDATION_REQUIRED');
    expect(updated.lines[0]?.comboSelections).toEqual(draft.lines[0]?.comboSelections);
    expect(domain.normalize(updated).checkoutReady).toBe(false);
  });

  it('separates cart presentation provenance and retains real checkpoint identity',async()=>{
    const catalog=await projectPublishedMfpCatalog(publication(),'MF01'),domain=createMfpOrderingDomain(catalog);
    const draft=domain.addCombo(domain.createDraft('dine-in'),comboInput),line=draft.lines[0]!;
    const mixed:MfpOrderingDraft={...draft,lines:[line,{...line,cartLineId:'L2',sourceProjection:{...catalog.source,fingerprint:'other',sourceFingerprint:'other'}}]};
    expect(presentMfpCart(mixed,catalog,'COMBINE')).toHaveLength(2);
    expect(presentMfpCart({...draft,lines:[line,{...line,cartLineId:'L2'}]},catalog,'COMBINE')).toHaveLength(1);
    const checkpoint={storeId:'MF01',port:'SMT',schemaVersion:1,appliedSeq:17,projectionHash:'actual-hash',appliedAt:'2026-10-05T14:00:00Z'} as const;
    expect(mfpOrderingSourceKey(checkpoint)).toContain('actual-hash');
    expect(checkpoint.appliedSeq).toBe(17);
    expect(mfpOrderingSourceKey(checkpoint)).not.toBe(mfpOrderingSourceKey(catalog.source));
  });

  it('renders the injected published catalog and its publish time on both existing surfaces',async()=>{
    const binding=createMfpCatalogReadBinding({storeId:'MF01',readPublished:async()=>publication()});
    await binding.readCatalog();
    for(const surface of ['MFP_PAD','MFP_MOBILE'] as const){
      const html=renderToStaticMarkup(<MfpOrderingRuntime surface={surface} security={security} sync={sync} projectionStore={projectionStore} checkout={checkout} catalogReadBinding={binding}/>);
      expect(html).toContain(`data-ordering-surface="${surface}"`);
      expect(html).toContain('Drink');expect(html).toContain('Meal');
      expect(html).toContain('dateTime="2026-10-05T15:00:00.000Z"');
      expect(html).not.toContain('999');
    }
  });

  it('shows actual read-admission failure and retry without fabricating a menu',async()=>{
    const binding=createMfpCatalogReadBinding({storeId:'MF01',readPublished:async()=>{throw new Error('MFP_ADMIN_CATALOG_READ_ADMISSION_UNAVAILABLE');}});
    await expect(binding.readCatalog()).rejects.toThrow('MFP_ADMIN_CATALOG_READ_ADMISSION_UNAVAILABLE');
    const html=renderToStaticMarkup(<MfpOrderingRuntime surface="MFP_PAD" security={security} sync={sync} projectionStore={projectionStore} checkout={checkout} catalogReadBinding={binding}/>);
    expect(html).toContain('MFP_ADMIN_CATALOG_READ_ADMISSION_UNAVAILABLE');expect(html).toContain('重新讀取');
    expect(html).not.toContain('Drink');expect(html).not.toContain('Meal');
  });

  it('keeps LKG visible with read-error/offline status and retry after a failed refresh',async()=>{
    let fail=false;const binding=createMfpCatalogReadBinding({storeId:'MF01',readPublished:async()=>{if(fail)throw new Error('READ_OFFLINE');return publication();}});
    const first=await binding.readCatalog();fail=true;await expect(binding.readCatalog()).rejects.toThrow('READ_OFFLINE');
    expect(binding.getSnapshot().catalog).toBe(first);
    const html=renderToStaticMarkup(<MfpOrderingWorkspace surface="MFP_PAD" catalog={first} security={security} syncSnapshot={syncSnapshot}
      catalogReadStatus={{reading:false,lastError:binding.getSnapshot().lastError,offline:true}} onCatalogRefresh={()=>{}}/>);
    expect(html).toContain('Drink');expect(html).toContain('離線');expect(html).toContain('重新讀取');
  });
});

describe('published catalog event lifecycle',()=>{
  it('coalesces startup/foreground/reconnect/invalidation, preserves LKG offline and cleans up listeners',async()=>{
    const events=new Map<string,()=>void>(),visibility=new Map<string,()=>void>();
    const navigator={onLine:true},document={visibilityState:'visible',addEventListener:(type:string,listener:EventListenerOrEventListenerObject)=>visibility.set(type,listener as ()=>void),removeEventListener:(type:string)=>visibility.delete(type)};
    const environment={navigator,document,addEventListener:(type:string,listener:()=>void)=>events.set(type,listener),removeEventListener:(type:string)=>events.delete(type)};
    let reads=0,release!:(value:unknown)=>void,invalidate:(()=>void)|undefined;
    const binding=createMfpCatalogReadBinding({storeId:'MF01',readPublished:()=>{reads++;return new Promise(resolve=>{release=resolve;});}});
    const connectivity:boolean[]=[];
    const stop=startMfpCatalogReadLifecycle(binding,environment as Parameters<typeof startMfpCatalogReadLifecycle>[1],refresh=>{invalidate=refresh;return()=>{invalidate=undefined;};},online=>connectivity.push(online));
    events.get('online')!();visibility.get('visibilitychange')!();invalidate!();expect(reads).toBe(1);
    release(publication());const initial=await binding.readCatalog();
    navigator.onLine=false;events.get('offline')!();invalidate!();expect(reads).toBe(1);expect(binding.getSnapshot().catalog).toBe(initial);
    document.visibilityState='hidden';visibility.get('visibilitychange')!();expect(reads).toBe(1);
    navigator.onLine=true;events.get('online')!();expect(reads).toBe(2);release(publication(8));await binding.readCatalog();
    expect(connectivity).toEqual([true,true,false,true]);stop();expect(events.size).toBe(0);expect(visibility.size).toBe(0);expect(invalidate).toBeUndefined();
  });
});
