import type {OwnerAuthSession,OwnerChannelHealth,OwnerPlanningSnapshot,OwnerReadModelSnapshot,OwnerRuntimePort,OwnerSellabilityItem} from './product-types';

const STORE_ID='MF01';
const OWNER_DEVICE_ID='owner-web-'+crypto.randomUUID();
const OWNER_MUTATION_HEADERS=Object.freeze({'content-type':'application/json','x-mfk-csrf':'MFK_IDENTITY_V1'});

export class OwnerRuntimeError extends Error{
  readonly code:string;
  constructor(code:string,message?:string){super(message??code);this.code=code;}
}

function cleanSession(value:unknown):OwnerAuthSession|null{
  if(!value||typeof value!=='object'||Array.isArray(value))return null;
  const row=value as Record<string,unknown>;
  const actorId=String(row.actorId??'').trim();
  const displayName=String(row.displayName??'').trim();
  const deviceId=String(row.deviceId??'').trim();
  const issuedAt=String(row.issuedAt??'').trim();
  const expiresAt=String(row.expiresAt??'').trim();
  const issuedAtMs=Date.parse(issuedAt),expiresAtMs=Date.parse(expiresAt);
  if(
    row.schema!=='MFK_IDENTITY_SESSION_V1'||row.state!=='AUTHENTICATED'||!actorId||!displayName||!deviceId||
    row.role!=='OWNER_READ_ONLY'||row.storeId!==STORE_ID||row.scope!=='STORE'||
    !Number.isFinite(issuedAtMs)||!Number.isFinite(expiresAtMs)||expiresAtMs<=issuedAtMs||expiresAtMs-issuedAtMs>24*60*60*1000||expiresAtMs<=Date.now()
  )return null;
  return Object.freeze({
    schema:'MFK_IDENTITY_SESSION_V1',state:'AUTHENTICATED',actorId,displayName,role:'OWNER_READ_ONLY',
    deviceId,storeId:'MF01',scope:'STORE',issuedAt,expiresAt,
  });
}
function hexToBytes(value:string){
  if(!/^[0-9a-f]+$/i.test(value)||value.length%2!==0)throw new OwnerRuntimeError('OWNER_AUTH_HEX_INVALID');
  const output=new Uint8Array(value.length/2);for(let i=0;i<output.length;i++)output[i]=Number.parseInt(value.slice(i*2,i*2+2),16);return output;
}
function bytesToHex(bytes:Uint8Array){return [...bytes].map(value=>value.toString(16).padStart(2,'0')).join('');}
async function derivePinKeyHex(pin:string,saltHex:string,iterations:number){
  if(!Number.isSafeInteger(iterations)||iterations<100000)throw new OwnerRuntimeError('OWNER_AUTH_ITERATIONS_INVALID');
  const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(pin),'PBKDF2',false,['deriveBits']);
  const bits=await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:hexToBytes(saltHex),iterations},key,256);
  return bytesToHex(new Uint8Array(bits));
}
async function hmacHex(keyHex:string,message:string){
  const key=await crypto.subtle.importKey('raw',hexToBytes(keyHex),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const signature=await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(message));return bytesToHex(new Uint8Array(signature));
}
async function ownerFetch(path:string,init:RequestInit={}){
  let response:Response;
  try{response=await fetch(path,{...init,credentials:'same-origin'});}catch{throw new OwnerRuntimeError('OWNER_NETWORK_ERROR','暫時未能連接 Owner 服務');}
  const body=await response.json().catch(()=>({})) as Record<string,unknown>;
  if(!response.ok)throw new OwnerRuntimeError(String(body.code||'OWNER_HTTP_'+response.status),String(body.message||body.code||'Owner 服務暫時不可用'));
  return body;
}
export async function refreshOwnerSession():Promise<OwnerAuthSession|null>{
  try{
    const body=await ownerFetch('/api/owner/auth/session?storeId='+encodeURIComponent(STORE_ID),{method:'GET',cache:'no-store'});
    return cleanSession(body);
  }catch{return null;}
}
export async function loginOwner(loginId:string,pin:string):Promise<OwnerAuthSession>{
  const id=String(loginId||'').trim(),cleanPin=String(pin||'').replace(/\D/g,'');
  if(!id)throw new OwnerRuntimeError('OWNER_LOGIN_ID_REQUIRED','請輸入登入編號');
  if(cleanPin.length<4||cleanPin.length>8)throw new OwnerRuntimeError('OWNER_PIN_INVALID','PIN 必須為 4–8 位數字');
  const challenge=await ownerFetch('/api/owner/auth/challenge?storeId='+encodeURIComponent(STORE_ID),{method:'POST',headers:OWNER_MUTATION_HEADERS,body:JSON.stringify({loginId:id})});
  const challengeId=String(challenge.challengeId??'').trim(),nonce=String(challenge.nonce??'').trim(),saltHex=String(challenge.saltHex??'').trim(),iterations=Number(challenge.iterations);
  if(!challengeId||!nonce||!saltHex||!Number.isSafeInteger(iterations))throw new OwnerRuntimeError('OWNER_AUTH_CHALLENGE_INVALID');
  const derived=await derivePinKeyHex(cleanPin,saltHex,iterations);
  const proofHex=await hmacHex(derived,'MFK_OWNER_LOGIN_V1\n'+challengeId+'\n'+id+'\n'+nonce);
  const body=await ownerFetch('/api/owner/auth/verify?storeId='+encodeURIComponent(STORE_ID),{method:'POST',headers:OWNER_MUTATION_HEADERS,body:JSON.stringify({loginId:id,challengeId,proofHex,deviceId:OWNER_DEVICE_ID})});
  const session=cleanSession(body);if(!session)throw new OwnerRuntimeError('OWNER_SESSION_INVALID');return session;
}
export async function logoutOwner(){
  try{await ownerFetch('/api/owner/auth/session?storeId='+encodeURIComponent(STORE_ID),{method:'POST',headers:OWNER_MUTATION_HEADERS});}catch{}
}
export async function readOwnerChannels():Promise<readonly OwnerChannelHealth[]>{
  const body=await ownerFetch('/api/owner/channels?storeId='+encodeURIComponent(STORE_ID),{
    method:'GET',cache:'no-store',
  });
  return Object.freeze(Array.isArray(body.channels)?body.channels as unknown as OwnerChannelHealth[]:[]);
}
export async function readOwnerPlanning(monthKey:string):Promise<OwnerPlanningSnapshot>{
  const body=await ownerFetch('/api/owner/planning?storeId='+encodeURIComponent(STORE_ID)+'&monthKey='+encodeURIComponent(monthKey),{
    method:'GET',cache:'no-store',
  });
  return body as unknown as OwnerPlanningSnapshot;
}
export async function readOwnerSellability():Promise<readonly OwnerSellabilityItem[]>{
  const body=await ownerFetch('/api/owner/sellability?storeId='+encodeURIComponent(STORE_ID),{
    method:'GET',cache:'no-store',
  });
  return Object.freeze(Array.isArray(body.items)?body.items as unknown as OwnerSellabilityItem[]:[]);
}
export function createCloudOwnerRuntimePort():OwnerRuntimePort{
  return Object.freeze({
    portId:'MFK_OWNER_PORT_V1' as const,
    readOwnerSession:refreshOwnerSession,loginOwner,logoutOwner,
    readChannels:readOwnerChannels,
    readPlanning:readOwnerPlanning,
    readSellability:readOwnerSellability,
    async readSnapshot():Promise<OwnerReadModelSnapshot>{
      const body=await ownerFetch('/api/owner/snapshot?storeId='+encodeURIComponent(STORE_ID),{method:'GET',cache:'no-store'});
      return body as unknown as OwnerReadModelSnapshot;
    },
  });
}
