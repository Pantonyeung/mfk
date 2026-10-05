import {validateMfkAdminConfigEnvelope,type MfkAdminConfigEnvelope} from '../../contracts/admin-config-sync-v1.ts';
import {validateRuntimeStaffAuthSnapshot,type StaffPinVerifier} from '../../contracts/staff-auth-v1.ts';
import {validateIdentitySessionView,type IdentitySessionView} from '../../contracts/identity-session-v1.ts';
import {OPTION_SET_CENTER_STORAGE_KEYS} from './admin-option-set-center.ts';
import {readAdminStored,writeAdminStored,type AdminRelease} from './admin-local-store.ts';

export type AdminBrowserSession=IdentitySessionView;
export interface RememberedAdminDevice{
  readonly state:'CONTINUE_AVAILABLE';
  readonly actorId:string;
  readonly displayName:string;
  readonly deviceId:string;
  readonly storeId:'MF01';
  readonly expiresAt:string;
}

const STORE_ID='MF01';
const DEVICE_STORAGE_KEY='mfk.admin.identity-device.v1';
let currentSession:AdminBrowserSession|null=null;
let sessionReadbackInFlight:Promise<AdminBrowserSession|null>|null=null;

function purgeLegacyBrowserCredential(){
  try{window.localStorage.removeItem('mfk.admin.browser-session.v1');}catch{}
  try{window.sessionStorage.removeItem('mfk.admin.browser-session.v1');}catch{}
}
function cleanSession(value:unknown):AdminBrowserSession|null{
  try{
    const session=validateIdentitySessionView(value);
    return session.role==='ADMIN'&&session.storeId===STORE_ID?session:null;
  }catch{return null;}
}
function cleanRememberedDevice(value:unknown):RememberedAdminDevice|null{
  if(!value||typeof value!=='object'||Array.isArray(value))return null;
  const row=value as Record<string,unknown>;
  const actorId=String(row.actorId??'').trim(),displayName=String(row.displayName??'').trim(),deviceId=String(row.deviceId??'').trim();
  const expiresAt=String(row.expiresAt??'').trim();
  if(row.state!=='CONTINUE_AVAILABLE'||row.storeId!==STORE_ID||!actorId||!displayName||!deviceId||!Number.isFinite(Date.parse(expiresAt)))return null;
  return Object.freeze({state:'CONTINUE_AVAILABLE',actorId,displayName,deviceId,storeId:STORE_ID,expiresAt});
}
function readDeviceId(){
  try{
    const value=String(window.localStorage.getItem(DEVICE_STORAGE_KEY)||'').trim();
    return /^[A-Za-z0-9._-]{8,160}$/.test(value)?value:'';
  }catch{return '';}
}
function deviceId(){
  const existing=readDeviceId();
  if(existing)return existing;
  const created='admin-'+crypto.randomUUID();
  try{window.localStorage.setItem(DEVICE_STORAGE_KEY,created);}catch{}
  return created;
}
export function readStoredAdminBrowserSession(){
  purgeLegacyBrowserCredential();
  return currentSession;
}
function hexToBytes(value:string){
  if(!/^[0-9a-f]+$/i.test(value)||value.length%2!==0)throw new Error('ADMIN_BROWSER_AUTH_HEX_INVALID');
  const out=new Uint8Array(value.length/2);
  for(let i=0;i<out.length;i++)out[i]=Number.parseInt(value.slice(i*2,i*2+2),16);
  return out;
}
function bytesToHex(bytes:Uint8Array){return [...bytes].map(value=>value.toString(16).padStart(2,'0')).join('');}
async function derivePinKeyHex(pin:string,saltHex:string,iterations:number){
  if(!Number.isSafeInteger(iterations)||iterations<100000)throw new Error('ADMIN_BROWSER_AUTH_ITERATIONS_INVALID');
  const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(pin),'PBKDF2',false,['deriveBits']);
  const bits=await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:hexToBytes(saltHex),iterations},key,256);
  return bytesToHex(new Uint8Array(bits));
}
async function hmacHex(keyHex:string,message:string){
  const key=await crypto.subtle.importKey('raw',hexToBytes(keyHex),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const signature=await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(message));
  return bytesToHex(new Uint8Array(signature));
}
class AdminBrowserHttpError extends Error{
  readonly status:number;
  constructor(status:number,code:string){super(code);this.status=status;}
}
export function isAdminBrowserUnauthorized(error:unknown){
  return error instanceof AdminBrowserHttpError&&error.status===401;
}
async function request(path:string,init:RequestInit={}){
  const response=await fetch(path,{...init,credentials:'include'});
  const body=await response.json().catch(()=>({})) as Record<string,unknown>;
  if(!response.ok)throw new AdminBrowserHttpError(response.status,String(body.code||'ADMIN_BROWSER_HTTP_'+response.status));
  return body;
}
const mutationHeaders=Object.freeze({'content-type':'application/json','x-mfk-csrf':'MFK_IDENTITY_V1'});

export async function loginAdminBrowser(loginId:string,pin:string,rememberDevice=true){
  purgeLegacyBrowserCredential();
  const account=String(loginId||'').trim();
  const cleanPin=String(pin||'').replace(/\D/g,'');
  if(!account)throw new Error('請輸入登入編號');
  if(cleanPin.length<4||cleanPin.length>8)throw new Error('PIN 必須為 4–8 位數字');
  const challenge=await request('/api/identity/admin/auth/challenge?storeId='+STORE_ID,{
    method:'POST',headers:mutationHeaders,body:JSON.stringify({loginId:account}),
  });
  const challengeId=String(challenge.challengeId??'').trim();
  const nonce=String(challenge.nonce??'').trim();
  const saltHex=String(challenge.saltHex??'').trim();
  const iterations=Number(challenge.iterations);
  if(!challengeId||!nonce||!saltHex||!Number.isSafeInteger(iterations))throw new Error('ADMIN_BROWSER_AUTH_CHALLENGE_INVALID');
  const derived=await derivePinKeyHex(cleanPin,saltHex,iterations);
  const proofHex=await hmacHex(derived,'MFK_IDENTITY_ADMIN_LOGIN_V1\n'+challengeId+'\n'+account+'\n'+nonce);
  const body=await request('/api/identity/admin/auth/verify?storeId='+STORE_ID,{
    method:'POST',headers:mutationHeaders,body:JSON.stringify({loginId:account,challengeId,proofHex,deviceId:deviceId(),rememberDevice}),
  });
  if(!cleanSession(body))throw new Error('ADMIN_BROWSER_SESSION_INVALID');
  const confirmed=await refreshAdminBrowserSession();
  if(!confirmed)throw new Error('ADMIN_BROWSER_SESSION_READBACK_REQUIRED');
  return confirmed;
}
export async function refreshAdminBrowserSession(){
  purgeLegacyBrowserCredential();
  try{
    const body=await request('/api/identity/admin/auth/session?storeId='+STORE_ID,{
      method:'GET',cache:'no-store',
    });
    const next=cleanSession(body);
    if(!next)throw new Error('ADMIN_BROWSER_SESSION_INVALID');
    currentSession=next;return next;
  }catch(error){
    currentSession=null;
    if(error instanceof AdminBrowserHttpError&&error.status===401)return null;
    throw error;
  }
}
export async function fetchWithCanonicalAdminSessionReadback(input:RequestInfo|URL,init:RequestInit={}){
  const run=()=>fetch(input,{...init,credentials:'include'});
  const response=await run();
  if(response.status!==401||!currentSession)return response;
  sessionReadbackInFlight??=refreshAdminBrowserSession().finally(()=>{sessionReadbackInFlight=null;});
  const confirmed=await sessionReadbackInFlight;
  return confirmed?run():response;
}
export async function readRememberedAdminDevice(){
  purgeLegacyBrowserCredential();
  try{
    const body=await request('/api/identity/admin/auth/remembered-device?storeId='+STORE_ID,{method:'GET',cache:'no-store'});
    const remembered=cleanRememberedDevice(body);
    if(!remembered||readDeviceId()!==remembered.deviceId)return null;
    return remembered;
  }catch(error){
    if(error instanceof AdminBrowserHttpError&&error.status===401)return null;
    throw error;
  }
}
export async function continueAdminBrowser(remembered?:RememberedAdminDevice){
  purgeLegacyBrowserCredential();
  const expected=remembered??await readRememberedAdminDevice();
  if(!expected)throw new Error('ADMIN_BROWSER_REMEMBERED_DEVICE_REQUIRED');
  const body=await request('/api/identity/admin/auth/remembered-device?storeId='+STORE_ID,{
    method:'POST',headers:mutationHeaders,body:JSON.stringify({deviceId:expected.deviceId}),
  });
  if(!cleanSession(body))throw new Error('ADMIN_BROWSER_SESSION_INVALID');
  const confirmed=await refreshAdminBrowserSession();
  if(!confirmed)throw new Error('ADMIN_BROWSER_SESSION_READBACK_REQUIRED');
  return confirmed;
}
export async function logoutAdminBrowser(forgetDevice=false){
  purgeLegacyBrowserCredential();
  try{
    await request('/api/identity/admin/auth/session?storeId='+STORE_ID,{
      method:'POST',headers:mutationHeaders,body:JSON.stringify({forgetDevice}),
    });
  }finally{currentSession=null;}
  const confirmed=await refreshAdminBrowserSession();
  if(confirmed)throw new Error('ADMIN_BROWSER_LOGOUT_NOT_CONFIRMED');
  return null;
}
export async function readCanonicalAdminActive(){
  const session=readStoredAdminBrowserSession();
  if(!session)throw new Error('ADMIN_BROWSER_SESSION_REQUIRED');
  const response=await fetchWithCanonicalAdminSessionReadback('/api/admin-browser/active?storeId='+encodeURIComponent(STORE_ID),{
    method:'GET',cache:'no-store',
  });
  const body=await response.json().catch(()=>({})) as Record<string,unknown>;
  if(!response.ok)throw new AdminBrowserHttpError(response.status,String(body.code||'ADMIN_BROWSER_HTTP_'+response.status));
  return validateMfkAdminConfigEnvelope(body);
}

function canonicalStaffDrafts(snapshot:Readonly<Record<string,unknown>>){
  try{
    const auth=validateRuntimeStaffAuthSnapshot(snapshot.staffAuth);
    return auth.staff.map(staff=>Object.freeze({
      id:staff.staffId,
      loginId:staff.loginId,
      name:staff.name,
      role:staff.role,
      pin:'',
      ...(staff.pinVerifier?{pinVerifier:Object.freeze({...staff.pinVerifier} as StaffPinVerifier)}:{}),
      scope:staff.scope,
      adminLogin:staff.adminLogin,
      active:staff.active,
      permissions:Object.freeze([...staff.permissions]),
    }));
  }catch{return Object.freeze([]);}
}
function writeIfPresent(snapshot:Readonly<Record<string,unknown>>,sourceKey:string,storageKey:string){
  if(Object.prototype.hasOwnProperty.call(snapshot,sourceKey))writeAdminStored(storageKey,snapshot[sourceKey]);
}
export function hydrateAdminFromCanonical(envelope:MfkAdminConfigEnvelope){
  const snapshot=envelope.snapshot;
  const staff=canonicalStaffDrafts(snapshot);
  if(snapshot.catalog)writeAdminStored('catalog-draft.v2',snapshot.catalog);
  writeAdminStored('catalog-dirty.v1',false);
  if(snapshot.optionCenter&&typeof snapshot.optionCenter==='object'&&!Array.isArray(snapshot.optionCenter)){
    const optionCenter=snapshot.optionCenter as Record<string,unknown>;
    writeAdminStored(OPTION_SET_CENTER_STORAGE_KEYS.sets,Array.isArray(optionCenter.sets)?optionCenter.sets:[]);
    writeAdminStored(OPTION_SET_CENTER_STORAGE_KEYS.productLinks,Array.isArray(optionCenter.productLinks)?optionCenter.productLinks:[]);
    writeAdminStored(OPTION_SET_CENTER_STORAGE_KEYS.dirty,false);
  }
  if(staff.length)writeAdminStored('staff.v1',staff);
  for(const [sourceKey,storageKey] of[
    ['availability','availability.v1'],['businessDay','business-day.v1'],['logicalPrinters','logical-printers.v1'],
    ['printTemplates','print-templates.v1'],['printRules','print-rules.v1'],['productMedia','product-media.v1'],
    ['storeSettings','store-settings.v1'],['quickReasons','quick-reasons.v1'],['channelPolicy','channel-policy.keeta.v1'],
    ['customerChannelPolicy','channel-policy.customer.v1'],['channelMapping','channel-mapping.keeta.v1'],
    ['capacity','capacity.v1'],['inventory','inventory-lite.v1'],['loyalty','loyalty.v1'],['coupons','coupons.v1'],
    ['pricingPromotions','pricing-promotions.v1'],['announcements','announcements.v1'],
  ] as const)writeIfPresent(snapshot,sourceKey,storageKey);
  if(snapshot.presentation&&typeof snapshot.presentation==='object'&&!Array.isArray(snapshot.presentation)){
    const presentation=snapshot.presentation as Record<string,unknown>;
    if(presentation.customer!==undefined)writeAdminStored('presentation.customer.v1',presentation.customer);
    if(presentation.owner!==undefined)writeAdminStored('presentation.owner.v1',presentation.owner);
    if(presentation.frontline!==undefined)writeAdminStored('presentation.frontline.v1',presentation.frontline);
  }
  const editableSnapshot=Object.freeze({...snapshot,staff,staffAuth:undefined});
  const release:AdminRelease=Object.freeze({
    version:envelope.revision,
    createdAt:envelope.publishedAt,
    label:'設定版本 R'+envelope.revision,
    fingerprint:envelope.adminFingerprint,
    snapshot:editableSnapshot,
    reason:'CANONICAL_CLOUD_HYDRATION',
  });
  const releases=readAdminStored<AdminRelease[]>('releases.v1',[]);
  writeAdminStored(
    'releases.v1',
    [release,...releases.filter(row=>!(row.createdAt===release.createdAt&&row.fingerprint===release.fingerprint))]
      .sort((a,b)=>Date.parse(b.createdAt)-Date.parse(a.createdAt))
      .slice(0,200),
  );
  writeAdminStored('active-release.v1',{version:envelope.revision,createdAt:envelope.publishedAt,fingerprint:envelope.adminFingerprint});
  const activePublishedAt=Date.parse(envelope.publishedAt);
  const pendingOutbox=readAdminStored<Array<{revision?:number;publishedAt?:string;fingerprint?:string}>>('sync-outbox.v1',[]).filter(row=>{
    if(row.fingerprint===envelope.fingerprint)return false;
    const at=Date.parse(String(row.publishedAt||''));
    if(Number.isFinite(at))return at>activePublishedAt;
    // Legacy pre-time-first outbox rows may not carry publishedAt.
    // Keep only rows that were historically queued after this diagnostic revision.
    const legacyRevision=Number(row.revision);
    return Number.isSafeInteger(legacyRevision)&&legacyRevision>envelope.revision;
  });
  writeAdminStored('sync-outbox.v1',pendingOutbox);
  writeAdminStored('sync-status.v1',{
    state:'PUBLISHED',
    revision:envelope.revision,
    fingerprint:envelope.fingerprint,
    adminFingerprint:envelope.adminFingerprint,
    cloudPublishedAt:envelope.publishedAt,
    updatedAt:new Date().toISOString(),
  });
  writeAdminStored('canonical-hydrated.v1',{
    revision:envelope.revision,
    fingerprint:envelope.fingerprint,
    publishedAt:envelope.publishedAt,
    hydratedAt:new Date().toISOString(),
  });
  return envelope.revision;
}
