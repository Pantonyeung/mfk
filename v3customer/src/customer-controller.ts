import {createCustomerPendingIntent,readCustomerLocalWorkspace,writeCustomerLocalWorkspace,type CustomerLocalWorkspace} from '../../v2customer/src/persistence';
import type {CustomerCartLine,CustomerCheckoutDraft,CustomerCommandResult,CustomerConnectionState,CustomerPendingIntent,CustomerReadModelSnapshot,CustomerRuntimePort} from '../../v2customer/src/product-types';
import {quotePublishedCart,publishedCartRepairs} from './customer-model';

export interface CustomerConsumerState{
  readonly connection:CustomerConnectionState;
  readonly snapshot:CustomerReadModelSnapshot|null;
  readonly workspace:CustomerLocalWorkspace;
  readonly busy:boolean;
  readonly message:string;
  readonly error:string|null;
  readonly intent:CustomerPendingIntent|null;
  readonly result:CustomerCommandResult|null;
}
const signature=(cart:readonly CustomerCartLine[],checkout:CustomerCheckoutDraft,revision:string)=>JSON.stringify([cart,checkout,revision]);
export function createCustomerConsumerController(port:CustomerRuntimePort,storage={read:readCustomerLocalWorkspace,write:writeCustomerLocalWorkspace}){
  const workspace=storage.read();
  const listeners=new Set<()=>void>();
  let state:CustomerConsumerState=Object.freeze({connection:'NOT_CONNECTED',snapshot:null,workspace,busy:false,message:'',error:null,
    intent:workspace.pendingIntents.find(row=>row.state==='PENDING'||row.state==='UNKNOWN')??workspace.pendingIntents.find(row=>JSON.stringify(row.cart)===JSON.stringify(workspace.cart))??(workspace.cart.length?null:workspace.pendingIntents.find(row=>row.state==='DELIVERED'))??null,result:null});
  let refreshFlight:Promise<void>|null=null;
  let commandFlight:Promise<void>|null=null;
  const update=(patch:Partial<CustomerConsumerState>)=>{state=Object.freeze({...state,...patch});for(const listener of listeners)listener();};
  const save=(patch:Partial<CustomerLocalWorkspace>)=>{
    const next={...state.workspace,...patch};
    storage.write(next);
    // Keep checkout-session evidence in memory; the existing writer omits it from durable checkout.
    update({workspace:Object.freeze(next)});
  };
  const remember=(intent:CustomerPendingIntent)=>{
    save({pendingIntents:[intent,...state.workspace.pendingIntents.filter(row=>row.submissionId!==intent.submissionId)]});
    update({intent});
  };
  const applyResult=(intent:CustomerPendingIntent,result:CustomerCommandResult)=>{
    if(result.state==='CONFIRMED'&&result.orderId&&result.displayCode&&result.committedAt&&Number.isSafeInteger(result.totalMinor)&&result.totalMinor!>=0){
      remember(Object.freeze({...intent,state:'DELIVERED',canonicalOrderId:result.orderId,canonicalDisplay:result.displayCode,
        committedAt:result.committedAt,updatedAt:new Date().toISOString(),lastMessage:result.message}));
      // The receipt is retained, not promoted into a fabricated history projection.
      if(JSON.stringify(state.workspace.cart)===JSON.stringify(intent.cart))save({cart:[],checkout:{...state.workspace.checkout,paymentEvidence:undefined}});
    }else{
      const nextState=result.state==='NOT_CONNECTED'?'NOT_CONNECTED':result.state==='REJECTED'||result.state==='FAILED'?'REJECTED':'UNKNOWN';
      remember(Object.freeze({...intent,state:nextState,updatedAt:new Date().toISOString(),lastMessage:result.message}));
    }
    update({message:result.message,result});
  };
  const readOriginal=async(intent:CustomerPendingIntent)=>{
    if(!port.readSubmission){update({message:'原本提交的結果暫時未能查詢，請稍後重試。'});return;}
    try{
      const result=await port.readSubmission(intent.submissionId);
      applyResult(intent,result.state==='CONFIRMED'||result.state==='REJECTED'?result:{...result,state:'UNKNOWN'});
    }
    catch{update({message:'未能查詢原本提交，請稍後重試；不會重新落單。'});}
  };
  const refresh=()=>{
    if(refreshFlight)return refreshFlight;
    update({connection:'LOADING',error:null});
    refreshFlight=Promise.resolve().then(async()=>{
      try{
        const snapshot=await port.readSnapshot();
        if(!snapshot.menu||!Array.isArray(snapshot.menu.products)||!Array.isArray(snapshot.activeOrders)||!Array.isArray(snapshot.history))throw new Error('CUSTOMER_SNAPSHOT_UNAVAILABLE');
        update({snapshot,connection:'READY',error:null});
      }catch(error){update({connection:'ERROR',error:error instanceof Error?error.message:'CUSTOMER_SNAPSHOT_UNAVAILABLE'});}
    }).finally(()=>{refreshFlight=null;});
    return refreshFlight;
  };
  const mutateCart=(cart:readonly CustomerCartLine[])=>{
    if(state.busy)return;
    save({cart,checkout:{...state.workspace.checkout,paymentEvidence:undefined}});
    if(state.intent?.state==='DELIVERED'||state.intent?.state==='REJECTED'||state.intent?.state==='NOT_CONNECTED')update({intent:null,result:null,message:''});
  };
  const submit=()=>{
    if(commandFlight)return commandFlight;
    update({busy:true,message:''});
    commandFlight=Promise.resolve().then(async()=>{
      const {cart,checkout,pendingIntents}=state.workspace;
      const unresolved=pendingIntents.find(row=>(row.state==='UNKNOWN'||row.state==='PENDING')&&JSON.stringify(row.cart)===JSON.stringify(cart));
      if(unresolved){await readOriginal(unresolved);return;}
      if(state.connection!=='READY'||!state.snapshot?.store?.channelAvailable||!port.submitOrder){update({message:'落單服務暫時未連接，請重試讀取門店資料。'});return;}
      const menu=state.snapshot.menu;
      const quote=quotePublishedCart(cart,menu);
      if(!menu||!cart.length||!quote||quote.freshness!=='CURRENT'||publishedCartRepairs(cart,menu).length){update({message:'餐點資料已更新，請返回記憶罐重新確認。'});return;}
      if(!checkout.name.trim()||checkout.phone.replace(/\D/g,'').length<8){update({message:'請填寫稱呼及有效電話號碼。'});return;}
      if(checkout.paymentMethod==='ELECTRONIC'){
        const channel=state.snapshot.paymentChannels?.find(row=>row.channelId===checkout.paymentChannelId);
        if(!channel?.qrImageUrl||channel.label!==checkout.paymentChannelLabel||checkout.paymentEvidence?.state!=='UPLOADED'||!checkout.paymentEvidence.evidenceRef){update({message:'請重新確認付款方式及上載憑證。'});return;}
      }
      const existing=pendingIntents.find(row=>signature(row.cart,row.checkout,row.menuRevision)===signature(cart,checkout,menu.revision)&&row.state!=='REJECTED');
      if(existing?.state==='DELIVERED'){update({intent:existing,message:'原本提交已收到門店回覆，請查看訂單。'});return;}
      const intent=existing??createCustomerPendingIntent(cart,checkout,menu.revision);
      // Persist before the one POST, including NOT_CONNECTED retries of this same identity.
      const pending=Object.freeze({...intent,state:'PENDING' as const,updatedAt:new Date().toISOString()});
      remember(pending);
      try{applyResult(pending,await port.submitOrder(pending));}
      catch{applyResult(pending,{state:'UNKNOWN',message:'提交結果未明，請查詢原本提交；不會自動重送。'});}
    }).finally(()=>{commandFlight=null;update({busy:false});});
    return commandFlight;
  };
  const readback=()=>{
    if(commandFlight)return commandFlight;
    if(!state.intent)return Promise.resolve();
    const intent=state.intent;
    update({busy:true});
    commandFlight=readOriginal(intent).finally(()=>{commandFlight=null;update({busy:false});});
    return commandFlight;
  };
  return Object.freeze({getSnapshot:()=>state,subscribe(listener:()=>void){listeners.add(listener);return()=>{listeners.delete(listener);};},refresh,submit,readback,
    addLine(line:CustomerCartLine){mutateCart([...state.workspace.cart,line]);},
    quantity(lineId:string,quantity:number){if(Number.isSafeInteger(quantity)&&quantity>0)mutateCart(state.workspace.cart.map(line=>line.lineId===lineId?{...line,quantity}:line));},
    removeLine(lineId:string){mutateCart(state.workspace.cart.filter(line=>line.lineId!==lineId));},
    checkout(checkout:CustomerCheckoutDraft){if(!state.busy)save({checkout});},
    async uploadEvidence(file:File){
      if(!port.uploadPaymentEvidence||state.connection!=='READY')throw new Error('付款憑證服務暫時未連接。');
      const checkout=state.workspace.checkout;
      const cart=state.workspace.cart;
      const result=await port.uploadPaymentEvidence(file);
      if(state.workspace.cart!==cart||state.workspace.checkout!==checkout)throw new Error('餐點或付款資料已更新，請重新上載憑證。');
      save({checkout:{...checkout,paymentEvidence:{fileName:file.name,mimeType:file.type,size:file.size,state:'UPLOADED',evidenceRef:result.evidenceRef}}});
    },
  });
}
export type CustomerConsumerController=ReturnType<typeof createCustomerConsumerController>;
