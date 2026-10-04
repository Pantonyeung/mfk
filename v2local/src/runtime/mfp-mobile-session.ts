import {validateIdentitySessionView,type IdentitySessionView} from '../../../contracts/identity-session-v1.ts';

export type MfpMobileSession=IdentitySessionView;
export interface RememberedMfpMobileDevice{
  readonly state:'CONTINUE_AVAILABLE';
  readonly actorId:string;
  readonly displayName:string;
  readonly deviceId:string;
  readonly storeId:'MF01';
  readonly expiresAt:string;
}

const BASE='/__mfk/mfp-auth';
const DEVICE_STORAGE_KEY='mfk:mfp-mobile:device:v1';
const MUTATION_HEADERS=Object.freeze({'content-type':'application/json','x-mfk-csrf':'MFK_IDENTITY_V1'});
let currentSession:MfpMobileSession|null=null;
const listeners=new Set<()=>void>();

function emit(){for(const listener of listeners)listener();}
export function subscribeMfpMobileSession(listener:()=>void){listeners.add(listener);return()=>listeners.delete(listener);}
export function readActiveMfpMobileSession(){return currentSession;}

function cleanSession(value:unknown):MfpMobileSession|null{
  try{
    const session=validateIdentitySessionView(value);
    return session.role==='MFP_OPERATOR'&&session.storeId==='MF01'?session:null;
  }catch{return null;}
}

function cleanRemembered(value:unknown):RememberedMfpMobileDevice|null{
  if(!value||typeof value!=='object'||Array.isArray(value))return null;
  const row=value as Record<string,unknown>;
  const actorId=String(row.actorId??'').trim();
  const displayName=String(row.displayName??'').trim();
  const deviceId=String(row.deviceId??'').trim();
  const expiresAt=String(row.expiresAt??'').trim();
  if(row.state!=='CONTINUE_AVAILABLE'||row.storeId!=='MF01'||!actorId||!displayName||!deviceId||!Number.isFinite(Date.parse(expiresAt)))return null;
  return Object.freeze({state:'CONTINUE_AVAILABLE',actorId,displayName,deviceId,storeId:'MF01',expiresAt});
}

function readDeviceId(){
  try{
    const value=String(localStorage.getItem(DEVICE_STORAGE_KEY)||'').trim();
    return /^[A-Za-z0-9._-]{8,160}$/.test(value)?value:'';
  }catch{return '';}
}

function deviceId(){
  const current=readDeviceId();
  if(current)return current;
  const created='mfp-mobile-'+crypto.randomUUID();
  try{localStorage.setItem(DEVICE_STORAGE_KEY,created);}catch{}
  return created;
}

function hexToBytes(value:string){
  if(!/^[0-9a-f]+$/i.test(value)||value.length%2!==0)throw new Error('MFP_MOBILE_AUTH_HEX_INVALID');
  const output=new Uint8Array(value.length/2);
  for(let index=0;index<output.length;index++)output[index]=Number.parseInt(value.slice(index*2,index*2+2),16);
  return output;
}

function bytesToHex(value:Uint8Array){return [...value].map(byte=>byte.toString(16).padStart(2,'0')).join('');}

async function derivePinKey(pin:string,saltHex:string,iterations:number){
  if(!Number.isSafeInteger(iterations)||iterations<100000)throw new Error('MFP_MOBILE_AUTH_ITERATIONS_INVALID');
  const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(pin),'PBKDF2',false,['deriveBits']);
  const bits=await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:hexToBytes(saltHex),iterations},key,256);
  return bytesToHex(new Uint8Array(bits));
}

async function hmacHex(keyHex:string,message:string){
  const key=await crypto.subtle.importKey('raw',hexToBytes(keyHex),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const signature=await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(message));
  return bytesToHex(new Uint8Array(signature));
}

export class MfpMobileHttpError extends Error{
  readonly status:number;
  constructor(status:number,code:string){super(code);this.status=status;}
}

async function request(path:string,init:RequestInit={}){
  const response=await fetch(BASE+path,{...init,credentials:'include'});
  const body=await response.json().catch(()=>({})) as Record<string,unknown>;
  if(!response.ok)throw new MfpMobileHttpError(response.status,String(body.code||'MFP_MOBILE_HTTP_'+response.status));
  return body;
}

export async function loginMfpMobile(loginId:string,pin:string,rememberDevice=true){
  const account=String(loginId||'').trim();
  const cleanPin=String(pin||'').replace(/\D/g,'');
  if(!account)throw new Error('請輸入登入編號');
  if(cleanPin.length<4||cleanPin.length>8)throw new Error('PIN 必須為 4–8 位數字');
  const challenge=await request('/auth/challenge',{
    method:'POST',headers:MUTATION_HEADERS,body:JSON.stringify({loginId:account}),
  });
  const challengeId=String(challenge.challengeId??'').trim();
  const nonce=String(challenge.nonce??'').trim();
  const saltHex=String(challenge.saltHex??'').trim();
  const iterations=Number(challenge.iterations);
  if(!challengeId||!nonce||!saltHex||!Number.isSafeInteger(iterations))throw new Error('MFP_MOBILE_AUTH_CHALLENGE_INVALID');
  const derived=await derivePinKey(cleanPin,saltHex,iterations);
  const proofHex=await hmacHex(derived,'MFK_IDENTITY_MFP_LOGIN_V1\n'+challengeId+'\n'+account+'\n'+nonce);
  const issued=await request('/auth/verify',{
    method:'POST',headers:MUTATION_HEADERS,
    body:JSON.stringify({loginId:account,challengeId,proofHex,deviceId:deviceId(),rememberDevice}),
  });
  if(!cleanSession(issued))throw new Error('MFP_MOBILE_SESSION_INVALID');
  const confirmed=await refreshMfpMobileSession();
  if(!confirmed)throw new Error('MFP_MOBILE_SESSION_READBACK_REQUIRED');
  return confirmed;
}

export async function refreshMfpMobileSession(){
  try{
    const body=await request('/auth/session',{method:'GET',cache:'no-store'});
    const next=cleanSession(body);
    if(!next)throw new Error('MFP_MOBILE_SESSION_INVALID');
    currentSession=next;emit();return next;
  }catch(error){
    currentSession=null;emit();
    if(error instanceof MfpMobileHttpError&&error.status===401)return null;
    throw error;
  }
}

export async function readRememberedMfpMobileDevice(){
  try{
    const body=await request('/auth/remembered-device',{method:'GET',cache:'no-store'});
    const remembered=cleanRemembered(body);
    if(!remembered||remembered.deviceId!==readDeviceId())return null;
    return remembered;
  }catch(error){
    if(error instanceof MfpMobileHttpError&&error.status===401)return null;
    throw error;
  }
}

export async function continueMfpMobile(remembered?:RememberedMfpMobileDevice){
  const expected=remembered??await readRememberedMfpMobileDevice();
  if(!expected)throw new Error('MFP_MOBILE_REMEMBERED_DEVICE_REQUIRED');
  const issued=await request('/auth/remembered-device',{
    method:'POST',headers:MUTATION_HEADERS,body:JSON.stringify({deviceId:expected.deviceId}),
  });
  if(!cleanSession(issued))throw new Error('MFP_MOBILE_SESSION_INVALID');
  const confirmed=await refreshMfpMobileSession();
  if(!confirmed)throw new Error('MFP_MOBILE_SESSION_READBACK_REQUIRED');
  return confirmed;
}

export async function logoutMfpMobile(forgetDevice=false){
  try{
    await request('/auth/session',{
      method:'POST',headers:MUTATION_HEADERS,body:JSON.stringify({forgetDevice}),
    });
  }finally{currentSession=null;emit();}
  const confirmed=await refreshMfpMobileSession();
  if(confirmed)throw new Error('MFP_MOBILE_LOGOUT_NOT_CONFIRMED');
  return null;
}

export async function assertMfpMobileFormalSubmitReady():Promise<never>{
  const response=await fetch('/__mfk/mfp-command',{
    method:'POST',credentials:'include',headers:MUTATION_HEADERS,body:'{}',
  });
  const body=await response.json().catch(()=>({})) as Record<string,unknown>;
  if(response.status===401||response.status===403){currentSession=null;emit();}
  throw new MfpMobileHttpError(response.status,String(body.code||'MFP_MOBILE_FORMAL_SUBMIT_BLOCKED'));
}
