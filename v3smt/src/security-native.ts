import {mfpRuntimeMode,type MfpNativeBridge} from './a9-runtime.ts';
import type {MfpDeviceIdentity,MfpSecurityAuthority,MfpStaffLoginResult,MfpStaffSession} from './security-port.ts';

interface NativeSecurityEnvironment{
  currentUrl:()=>URL;bridge:()=>MfpNativeBridge|undefined;
  listenWindow:(listener:(event:{data:unknown})=>void)=>(()=>void);
  randomUUID:()=>string;setTimer:(callback:()=>void,timeoutMs:number)=>unknown;clearTimer:(timer:unknown)=>void;
}
function environment():NativeSecurityEnvironment{return{
  currentUrl:()=>new URL(window.location.href),bridge:()=>window.moreFunNative,
  listenWindow:listener=>{window.addEventListener('message',listener);return()=>window.removeEventListener('message',listener);},
  randomUUID:()=>crypto.randomUUID(),setTimer:(callback,ms)=>window.setTimeout(callback,ms),clearTimer:timer=>window.clearTimeout(timer as number),
};}
const APP_ORIGIN='https://appassets.androidplatform.net';
const NATIVE_SECURITY_PATHS=new Set(['/runtime/index.html','/baseline/index.html']);
function trustedNativeSecuritySurface(url:URL,bridge:MfpNativeBridge|undefined){
  return mfpRuntimeMode(url)==='ANDROID_RUNTIME'||Boolean(bridge)&&url.origin===APP_ORIGIN&&NATIVE_SECURITY_PATHS.has(url.pathname);
}
function row(value:unknown):Record<string,unknown>{if(!value||typeof value!=='object'||Array.isArray(value))throw new Error('MFP_SECURITY_RESPONSE_INVALID');return value as Record<string,unknown>;}
function rejectPrivate(value:unknown){
  if(Array.isArray(value)){value.forEach(rejectPrivate);return;}
  if(value&&typeof value==='object')for(const [key,item] of Object.entries(value)){
    if(/pin|verifier|hashhex|salthex|credential|payloadjson|staffauth|secret|password/i.test(key))throw new Error('MFP_SECURITY_PRIVATE_RESPONSE_FORBIDDEN');rejectPrivate(item);
  }
}
function session(value:unknown):MfpStaffSession{
  const result=row(value);rejectPrivate(result);
  const allowed=['state','staffSessionRef','staffId','displayName','role','scope','permissions','issuedAt','expiresAt','deviceId','storeId','sessionRevision'];
  if(Object.keys(result).some(key=>!allowed.includes(key))||result.state!=='AUTHENTICATED'||allowed.filter(key=>key!=='sessionRevision'&&key!=='permissions').some(key=>typeof result[key]!=='string'||!String(result[key]).trim())||!Array.isArray(result.permissions)||result.permissions.some(p=>typeof p!=='string'))throw new Error('MFP_STAFF_SESSION_INVALID');
  return Object.freeze({...result,permissions:Object.freeze([...result.permissions])}) as unknown as MfpStaffSession;
}
export function createMfpNativeSecurityAuthority(override?:Partial<NativeSecurityEnvironment>,timeoutMs=25000):MfpSecurityAuthority{
  const env={...environment(),...override};let device:MfpDeviceIdentity|undefined;let localIdentity:MfpDeviceIdentity|undefined;
  const request=(type:string,identity:MfpDeviceIdentity,extra:Record<string,unknown>={}):Promise<Record<string,unknown>>=>{
    localIdentity=identity;
    const bridge=env.bridge();
    if(!trustedNativeSecuritySurface(env.currentUrl(),bridge))return Promise.reject(new Error('MFP_SECURITY_NATIVE_REQUIRED'));
    if(!bridge)return Promise.reject(new Error('MFP_NATIVE_BRIDGE_UNAVAILABLE'));
    const requestId='mfp-security-'+env.randomUUID();
    return new Promise((resolve,reject)=>{
      let settled=false,timer:unknown;
      const finish=(error:Error|null,result?:Record<string,unknown>)=>{if(settled)return;settled=true;env.clearTimer(timer);stop();bridge.removeEventListener?.('message',onMessage);if(error)reject(error);else resolve(result!);};
      const onMessage=(event:{data:unknown})=>{
        if(typeof event.data!=='string')return;
        let response:Record<string,unknown>;try{response=row(JSON.parse(event.data));}catch{return;}
        if(response.requestId!==requestId)return;
        if(response.type==='carrier.error'){finish(new Error(typeof response.errorCode==='string'&&/^[A-Z0-9_:-]{1,160}$/.test(response.errorCode)?response.errorCode:'MFP_NATIVE_SECURITY_FAILED'));return;}
        if(response.type!=='mfp.security.result.v1'||response.protocolVersion!==1)return;
        try{const value=row(response.result);rejectPrivate(value);finish(null,value);}catch(error){finish(error instanceof Error?error:new Error('MFP_SECURITY_RESPONSE_INVALID'));}
      };
      const stop=env.listenWindow(onMessage);bridge.addEventListener?.('message',onMessage);
      timer=env.setTimer(()=>finish(new Error('MFP_NATIVE_SECURITY_TIMEOUT')),timeoutMs);
      try{bridge.postMessage(JSON.stringify({protocolVersion:1,requestId,type,storeId:identity.storeId,deviceId:identity.deviceId,installationId:identity.installationId,deviceClass:identity.deviceClass,...extra}));}catch{finish(new Error('MFP_NATIVE_BRIDGE_POST_FAILED'));}
    });
  };
  const deviceResult=(value:Record<string,unknown>,expected:MfpDeviceIdentity)=>{
    if(['storeId','deviceId','installationId','deviceClass'].some(key=>value[key]!==expected[key as keyof MfpDeviceIdentity]))throw new Error('MFP_DEVICE_AUTHORIZATION_IDENTITY_MISMATCH');
    if(!['AUTHORIZED','REVOKED','UNKNOWN'].includes(String(value.status)))throw new Error('MFP_DEVICE_AUTHORIZATION_INVALID');
    device=Object.freeze({...expected,status:value.status as MfpDeviceIdentity['status'],lastSeenAt:new Date().toISOString()});return device;
  };
  const current=(input:{storeId:string;deviceId:string})=>{const identity=localIdentity??device;if(!identity||identity.storeId!==input.storeId||identity.deviceId!==input.deviceId)throw new Error('MFP_SECURITY_DEVICE_REQUIRED');return identity;};
  const authority:MfpSecurityAuthority={
    async readDeviceAuthorization(expected){return deviceResult(await request('mfp.security.device.read.v1',expected),expected);},
    async pairDevice(expected,pairingCode){return deviceResult(await request('mfp.security.device.pair.v1',expected,{pairingCode}),expected);},
    async revokeDevice(expected){return deviceResult(await request('mfp.security.device.revoke.v1',expected),expected);},
    async fetchNativeConfig(expected){const value=await request('mfp.security.config.fetch.v1',expected);if(!Number.isSafeInteger(value.sourceRevision)||Number(value.sourceRevision)<1||typeof value.sourceFingerprint!=='string'||!value.sourceFingerprint||!/^sha256:[0-9a-f]{64}$/.test(String(value.businessDigest))||!/^sha256:[0-9a-f]{64}$/.test(String(value.securityDigest))||value.acknowledged!==true||typeof value.replayed!=='boolean'||Object.keys(value).some(key=>!['sourceRevision','sourceFingerprint','businessDigest','securityDigest','replayed','acknowledged'].includes(key)))throw new Error('MFP_CONFIG_READBACK_INVALID');return Object.freeze({...value});},
    async loginStaff(input):Promise<MfpStaffLoginResult>{const expected=current(input),value=await request('mfp.security.staff.login.v1',expected,{staffId:input.staffId,proof:input.proof});if(value.state==='AUTHENTICATED')return Object.freeze({state:'AUTHENTICATED',session:session(value.session)});if(!['EXPIRED','REVOKED','UNAUTHORIZED','UNKNOWN'].includes(String(value.state)))throw new Error('MFP_STAFF_SESSION_INVALID');return Object.freeze({state:value.state as 'EXPIRED'|'REVOKED'|'UNAUTHORIZED'|'UNKNOWN'});},
    async readStaffSession(input){const value=await request('mfp.security.staff.read.v1',current(input),{staffSessionRef:input.staffSessionRef});if(value.state==='AUTHENTICATED')return session(value);if(!['EXPIRED','REVOKED','UNAUTHORIZED','UNKNOWN'].includes(String(value.state)))throw new Error('MFP_STAFF_SESSION_INVALID');throw new Error('MFP_STAFF_SESSION_'+value.state);},
    async logoutStaff(input){await request('mfp.security.staff.logout.v1',current(input),{staffSessionRef:input.staffSessionRef});},
  };
  return Object.freeze(authority);
}
