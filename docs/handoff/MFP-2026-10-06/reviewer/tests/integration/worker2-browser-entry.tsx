// Independent local-only review harness. No live provider or transaction entry.
import {createRoot} from 'react-dom/client';
import {createMfkAdminConfigEnvelope} from '../contracts/admin-config-sync-v1.ts';
import {browserSafeAdminActiveReadback} from '../contracts/admin-browser-active-readback-v1.ts';
import {MfpOrderingRuntime} from './src/ordering-runtime.tsx';
import {createMfpCatalogReadBinding} from './src/catalog-read-binding.ts';
import './src/styles.css';

let revision=7,fail=false,reads=0,invalidate:undefined|(()=>void);
function publication(){
  return browserSafeAdminActiveReadback(createMfkAdminConfigEnvelope({storeId:'MF01',revision,publishedAt:`2026-10-05T15:0${revision-7}:00.000Z`,adminFingerprint:`review-admin-${revision}`,snapshot:{storeSettings:{currency:'HKD'},catalog:{
    categories:[{id:'food',name:'Review Food',active:true,position:0}],
    products:[{id:'drink',categoryId:'food',name:'Review Drink',active:true,basePrice:'90.00',modifierGroupIds:['milk'],takeawaySurchargeEnabled:true,takeawayAdjustment:'2.00'}],
    combos:[{id:'meal',name:'Review Meal',active:true,basePrice:'50.00',takeawaySurchargeEnabled:false,takeawayAdjustment:'0.00',mainPoolId:'main',addonPoolIds:['addon']}],
    comboPools:['main','addon'].map(id=>({id,name:id,kind:id==='main'?'MAIN_COURSE':'ADDON',...(id==='addon'?{addonKind:'DRINK'}:{}),active:true,groups:[{id:'g',name:id,required:true,min:1,max:1,position:0,bands:[{id:'b',name:'Review Band',active:true,priceStatus:'READY',priceAdjustment:'2.00',position:0}],choices:[{id:'choice',choiceType:'PRODUCT',productId:'drink',bandId:'b',label:'Review Child',active:true,priceStatus:'READY',priceAdjustment:'1.00',position:0}]}]})),
  },optionCenter:{sets:[{id:'milk',name:'Review Milk',active:true,required:true,selection:'SINGLE',min:1,max:1,allowQuantities:false,options:[{id:'oat',name:'Review Oat',active:true,priceAdjustment:'2.00',position:0},{id:'soy',name:'Review Soy',active:true,priceAdjustment:revision===7?'3.00':'4.00',position:1}]}],productLinks:[{productId:'drink',setId:'milk',defaultOptionIds:['oat']}]}}}));
}
const binding=createMfpCatalogReadBinding({storeId:'MF01',readPublished:async()=>{reads++;await new Promise(resolve=>setTimeout(resolve,15));if(fail)throw new Error('REVIEW_PROVIDER_UNAVAILABLE');return publication();}});
const now=Date.now();
const security={getSnapshot:()=>({device:{deviceId:'REVIEW-PAD',storeId:'MF01',status:'AUTHORIZED'},session:{state:'AUTHENTICATED',deviceId:'REVIEW-PAD',storeId:'MF01',displayName:'Reviewer Fixture',expiresAt:new Date(now+3600000).toISOString()},sessionState:'AUTHENTICATED'}),precheckAction(){},precheckFrontlineAction(){}} as any;
const syncSnapshot={connection:'CONNECTED',state:'READY',headSeq:999,appliedSeq:999,lkgAvailable:true,lastDoorbellAt:null,lastHeadReadAt:null,lastAppliedAt:null,lastAckAt:null,lastError:null};
const sync={getSnapshot:()=>syncSnapshot,subscribe:()=>()=>{}} as any;
const projectionStore={readActive:async()=>null,commitAtomically:async()=>{}} as any;
const surface=new URL(location.href).searchParams.get('mobile')?'MFP_MOBILE':'MFP_PAD';
(window as any).worker2Review={binding,get reads(){return reads;},invalidate(){invalidate?.();},publish(){revision++;invalidate?.();},fail(){fail=true;invalidate?.();},recover(){fail=false;invalidate?.();}};
createRoot(document.getElementById('root')!).render(<MfpOrderingRuntime surface={surface} security={security} sync={sync} projectionStore={projectionStore} catalogReadBinding={binding} subscribeCatalogInvalidation={refresh=>{invalidate=refresh;return()=>{invalidate=undefined;};}}/>);
