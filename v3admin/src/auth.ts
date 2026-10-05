import {
  MFK_SINGLE_STORE_ID,
  validateIdentitySessionView,
  type IdentitySessionView,
} from '../../contracts/identity-session-v1.ts';
import {v3AdminDeviceId} from './device-id.ts';

export type V3AdminSession=IdentitySessionView;

export interface RememberedV3AdminDevice{
  readonly state:'CONTINUE_AVAILABLE';
  readonly actorId:string;
  readonly displayName:string;
  readonly deviceId:string;
  readonly storeId:typeof MFK_SINGLE_STORE_ID;
  readonly expiresAt:string;
}

interface Challenge{
  readonly challengeId:string;
  readonly nonce:string;
  readonly saltHex:string;
  readonly iterations:number;
}

export class V3AdminHttpError extends Error{
  readonly status:number;
  readonly code:string;
  constructor(status:number,code:string){super(code);this.name='V3AdminHttpError';this.status=status;this.code=code;}
}

const mutationHeaders=Object.freeze({'content-type':'application/json','x-mfk-csrf':'MFK_IDENTITY_V1'});
let currentSession:V3AdminSession|null=null;
let sessionReadbackInFlight:Promise<V3AdminSession|null>|null=null;
let sessionEpoch=0;
const listeners=new Set<(session:V3AdminSession|null)=>void>();

function apiBase(){
  return (import.meta.env.VITE_MFK_ADMIN_API_BASE as string|undefined)?.replace(/\/$/,'')??'';
}
function setCurrentSession(session:V3AdminSession|null){
  currentSession=session;
  for(const listener of listeners)listener(session);
  return session;
}
function hexToBytes(value:string){
  if(!/^[0-9a-f]+$/i.test(value)||value.length%2!==0)throw new Error('V3_ADMIN_AUTH_HEX_INVALID');
  const out=new Uint8Array(value.length/2);
  for(let i=0;i<out.length;i++)out[i]=Number.parseInt(value.slice(i*2,i*2+2),16);
  return out;
}
function bytesToHex(bytes:Uint8Array){return [...bytes].map(value=>value.toString(16).padStart(2,'0')).join('');}
async function derivePinKeyHex(pin:string,saltHex:string,iterations:number){
  if(!Number.isSafeInteger(iterations)||iterations<100000)throw new Error('V3_ADMIN_AUTH_ITERATIONS_INVALID');
  const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(pin),'PBKDF2',false,['deriveBits']);
  const bits=await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:hexToBytes(saltHex),iterations},key,256);
  return bytesToHex(new Uint8Array(bits));
}
async function hmacHex(keyHex:string,message:string){
  const key=await crypto.subtle.importKey('raw',hexToBytes(keyHex),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const signature=await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(message));
  return bytesToHex(new Uint8Array(signature));
}
async function request(path:string,init:RequestInit={}){
  const response=await fetch(apiBase()+path,{...init,credentials:'include',cache:'no-store'});
  const body=await response.json().catch(()=>({})) as Record<string,unknown>;
  if(!response.ok)throw new V3AdminHttpError(response.status,String(body.message||body.code||'V3_ADMIN_HTTP_'+response.status));
  return body;
}
function cleanRememberedDevice(value:unknown):RememberedV3AdminDevice|null{
  if(!value||typeof value!=='object'||Array.isArray(value))return null;
  const row=value as Record<string,unknown>;
  const actorId=String(row.actorId??'').trim(),displayName=String(row.displayName??'').trim(),deviceId=String(row.deviceId??'').trim();
  const expiresAt=String(row.expiresAt??'').trim();
  if(row.state!=='CONTINUE_AVAILABLE'||row.storeId!==MFK_SINGLE_STORE_ID||!actorId||!displayName||!deviceId||!Number.isFinite(Date.parse(expiresAt)))return null;
  return Object.freeze({state:'CONTINUE_AVAILABLE',actorId,displayName,deviceId,storeId:MFK_SINGLE_STORE_ID,expiresAt});
}

export function subscribeV3AdminSession(listener:(session:V3AdminSession|null)=>void){
  listeners.add(listener);
  listener(currentSession);
  return()=>{listeners.delete(listener);};
}

export async function deriveV3AdminProofHex(input:{
  readonly pin:string;
  readonly loginId:string;
  readonly challengeId:string;
  readonly nonce:string;
  readonly saltHex:string;
  readonly iterations:number;
}){
  const derived=await derivePinKeyHex(input.pin,input.saltHex,input.iterations);
  return hmacHex(derived,'MFK_IDENTITY_ADMIN_LOGIN_V1\n'+input.challengeId+'\n'+input.loginId+'\n'+input.nonce);
}

export async function refreshV3AdminSession(expectedEpoch=sessionEpoch){
  try{
    const body=await request('/api/identity/admin/auth/session?storeId='+MFK_SINGLE_STORE_ID,{method:'GET'});
    if(expectedEpoch!==sessionEpoch)return null;
    const session=validateIdentitySessionView(body);
    if(session.role!=='ADMIN')throw new Error('V3_ADMIN_SESSION_ROLE_INVALID');
    return setCurrentSession(session);
  }catch(error){
    if(expectedEpoch!==sessionEpoch)return null;
    setCurrentSession(null);
    if(error instanceof V3AdminHttpError&&error.status===401)return null;
    throw error;
  }
}

export async function loginV3Admin(loginId:string,pin:string,rememberDevice=true):Promise<V3AdminSession>{
  const account=String(loginId||'').trim();
  const cleanPin=String(pin||'').replace(/\D/g,'');
  if(!account)throw new Error('請輸入登入編號');
  if(cleanPin.length<4||cleanPin.length>8)throw new Error('PIN 必須為 4–8 位數字');
  const expectedEpoch=++sessionEpoch;
  const rawChallenge=await request('/api/identity/admin/auth/challenge?storeId='+MFK_SINGLE_STORE_ID,{
    method:'POST',headers:mutationHeaders,body:JSON.stringify({loginId:account}),
  });
  const challenge:Challenge={
    challengeId:String(rawChallenge.challengeId??'').trim(),
    nonce:String(rawChallenge.nonce??'').trim(),
    saltHex:String(rawChallenge.saltHex??'').trim(),
    iterations:Number(rawChallenge.iterations),
  };
  if(!challenge.challengeId||!challenge.nonce||!challenge.saltHex||!Number.isSafeInteger(challenge.iterations))throw new Error('V3_ADMIN_AUTH_CHALLENGE_INVALID');
  const proofHex=await deriveV3AdminProofHex({pin:cleanPin,loginId:account,...challenge});
  const verified=await request('/api/identity/admin/auth/verify?storeId='+MFK_SINGLE_STORE_ID,{
    method:'POST',headers:mutationHeaders,
    body:JSON.stringify({loginId:account,challengeId:challenge.challengeId,proofHex,deviceId:v3AdminDeviceId(),rememberDevice}),
  });
  validateIdentitySessionView(verified);
  const confirmed=await refreshV3AdminSession(expectedEpoch);
  if(!confirmed)throw new Error('V3_ADMIN_SESSION_READBACK_REQUIRED');
  return confirmed;
}

export async function readRememberedV3AdminDevice(){
  try{
    const body=await request('/api/identity/admin/auth/remembered-device?storeId='+MFK_SINGLE_STORE_ID,{method:'GET'});
    const remembered=cleanRememberedDevice(body);
    if(!remembered||remembered.deviceId!==v3AdminDeviceId())return null;
    return remembered;
  }catch(error){
    if(error instanceof V3AdminHttpError&&error.status===401)return null;
    throw error;
  }
}

export async function continueV3Admin(remembered?:RememberedV3AdminDevice){
  const expectedEpoch=++sessionEpoch;
  const expected=remembered??await readRememberedV3AdminDevice();
  if(!expected)throw new Error('V3_ADMIN_REMEMBERED_DEVICE_REQUIRED');
  const body=await request('/api/identity/admin/auth/remembered-device?storeId='+MFK_SINGLE_STORE_ID,{
    method:'POST',headers:mutationHeaders,body:JSON.stringify({deviceId:expected.deviceId}),
  });
  validateIdentitySessionView(body);
  const confirmed=await refreshV3AdminSession(expectedEpoch);
  if(!confirmed)throw new Error('V3_ADMIN_SESSION_READBACK_REQUIRED');
  return confirmed;
}

export async function forgetRememberedV3AdminDevice(){
  await request('/api/identity/admin/auth/remembered-device?storeId='+MFK_SINGLE_STORE_ID,{method:'DELETE',headers:mutationHeaders});
}

export async function logoutV3Admin(forgetDevice=false){
  const expectedEpoch=++sessionEpoch;
  setCurrentSession(null);
  try{
    await request('/api/identity/admin/auth/session?storeId='+MFK_SINGLE_STORE_ID,{
      method:'POST',headers:mutationHeaders,body:JSON.stringify({forgetDevice}),
    });
  }finally{if(expectedEpoch===sessionEpoch)setCurrentSession(null);}
  const confirmed=await refreshV3AdminSession(expectedEpoch);
  if(confirmed)throw new Error('V3_ADMIN_LOGOUT_NOT_CONFIRMED');
  return null;
}

export async function fetchWithV3AdminSessionReadback(input:RequestInfo|URL,init:RequestInit={}){
  const run=()=>fetch(input,{...init,credentials:'include'});
  const response=await run();
  if(response.status!==401||!currentSession)return response;
  sessionReadbackInFlight??=refreshV3AdminSession().finally(()=>{sessionReadbackInFlight=null;});
  const confirmed=await sessionReadbackInFlight;
  return confirmed?run():response;
}
