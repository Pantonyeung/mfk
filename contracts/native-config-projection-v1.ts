import {validateMfkAdminConfigEnvelope,type MfkAdminConfigEnvelope} from './admin-config-sync-v1.ts';

export const MFP_NATIVE_BUSINESS_CONFIG_SCHEMA='MFP_NATIVE_BUSINESS_CONFIG_V1' as const;
export const MFP_NATIVE_SECURITY_CONFIG_SCHEMA='MFP_NATIVE_SECURITY_CONFIG_V1' as const;
export const MFP_NATIVE_BUSINESS_SECTIONS=Object.freeze(['catalog','optionCenter','posTenders','logicalPrinters','printTemplates','printRules','printTemplateCatalog','printTemplateProfile','availability','capacity','storeSettings','businessDay','pricingPolicy']);
export interface MfpNativeConfigProjection{
  readonly schema:typeof MFP_NATIVE_BUSINESS_CONFIG_SCHEMA|typeof MFP_NATIVE_SECURITY_CONFIG_SCHEMA;
  readonly storeId:string;
  readonly sourceRevision:number;
  readonly sourceFingerprint:string;
  readonly publishedAt:string;
  readonly adminFingerprint:string;
  /** Exact UTF-8 JSON payload. Digest never replaces canonical source identity. */
  readonly payloadJson:string;
  readonly digest:string;
}
function record(value:unknown):Record<string,unknown>{if(!value||typeof value!=='object'||Array.isArray(value))throw new Error('MFP_NATIVE_PROJECTION_INVALID');return value as Record<string,unknown>;}
function safeBusiness(value:unknown):unknown{
  if(Array.isArray(value))return value.map(safeBusiness);
  if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).map(([key,item])=>{
    const compact=key.toLowerCase().replace(/[^a-z0-9]/g,'');
    if(/secret|password|passwd|verifier|credential|token|session|apikey|privatekey|staffauth|pin(?:hash|salt|code)|authorization/.test(compact)||compact==='pin')throw new Error('MFP_NATIVE_BUSINESS_SENSITIVE_FIELD');
    return [key,safeBusiness(item)];
  }));
  if(typeof value==='string'&&(/\bBearer\s+\S+|-----BEGIN .*PRIVATE KEY-----|[a-z][a-z0-9+.-]*:\/\/[^/\s]*@|[?&](?:token|secret|api[_-]?key|password)=/i.test(value)))throw new Error('MFP_NATIVE_BUSINESS_SENSITIVE_FIELD');
  return value;
}
function securityPayload(snapshot:Readonly<Record<string,unknown>>){
  const auth=record(snapshot.staffAuth);if(!Array.isArray(auth.staff))throw new Error('MFP_NATIVE_SECURITY_STAFF_REQUIRED');
  const ids=new Set<string>(),logins=new Set<string>();
  const staff=auth.staff.map(raw=>{
    const item=record(raw),staffId=item.staffId,loginId=item.loginId,displayName=item.name??item.displayName;
    if([staffId,loginId,displayName].some(v=>typeof v!=='string'||!v.trim()||v!==v.trim()||v.length>160)||ids.has(staffId as string)||logins.has(loginId as string))throw new Error('MFP_NATIVE_SECURITY_STAFF_INVALID');
    ids.add(staffId as string);logins.add(loginId as string);
    if(!['STAFF','MANAGER','OWNER','VIEWER'].includes(String(item.role))||!['STORE','MULTI_STORE','REPORT_ONLY'].includes(String(item.scope))||typeof item.active!=='boolean'||!Array.isArray(item.permissions)||item.permissions.some(v=>typeof v!=='string'||!v.trim()))throw new Error('MFP_NATIVE_SECURITY_STAFF_INVALID');
    let pinVerifier:unknown;
    if(item.pinVerifier!==undefined){const verifier=record(item.pinVerifier);
      if(verifier.algorithm!=='PBKDF2-SHA256'||typeof verifier.iterations!=='number'||!Number.isSafeInteger(verifier.iterations)||verifier.iterations<100000||verifier.iterations>1000000||typeof verifier.saltHex!=='string'||!(/^(?:[0-9a-f]{2}){16,64}$/i.test(verifier.saltHex))||typeof verifier.hashHex!=='string'||!(/^[0-9a-f]{64}$/i.test(verifier.hashHex)))throw new Error('MFP_NATIVE_SECURITY_VERIFIER_INVALID');
      pinVerifier={algorithm:verifier.algorithm,iterations:verifier.iterations,saltHex:verifier.saltHex,hashHex:verifier.hashHex};
    }
    if(item.active&&!pinVerifier)throw new Error('MFP_NATIVE_SECURITY_VERIFIER_REQUIRED');
    return {staffId,loginId,displayName,role:item.role,scope:item.scope,permissions:[...item.permissions],active:item.active,...(pinVerifier?{pinVerifier}:{})};
  });
  return {staff};
}
export async function nativeProjectionDigest(value:Omit<MfpNativeConfigProjection,'digest'>){
  const material=['MFP_NATIVE_PROJECTION_DIGEST_V1',value.schema,value.storeId,value.sourceRevision,value.sourceFingerprint,value.publishedAt,value.adminFingerprint,value.payloadJson].join('\n');
  const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(material));
  return 'sha256:'+[...new Uint8Array(hash)].map(v=>v.toString(16).padStart(2,'0')).join('');
}
/** Server-only deterministic privacy boundary over the single canonical published active. */
export async function createNativeConfigProjection(input:MfkAdminConfigEnvelope,kind:'BUSINESS'|'SECURITY'):Promise<MfpNativeConfigProjection>{
  const active=validateMfkAdminConfigEnvelope(input);
  const payload=kind==='BUSINESS'?safeBusiness(Object.fromEntries(MFP_NATIVE_BUSINESS_SECTIONS.filter(key=>Object.hasOwn(active.snapshot,key)).map(key=>[key,active.snapshot[key]]))):securityPayload(active.snapshot);
  if(kind==='BUSINESS'&&(!active.snapshot.catalog||!active.snapshot.posTenders))throw new Error('MFP_NATIVE_BUSINESS_REQUIRED_SECTION');
  const base={schema:kind==='BUSINESS'?MFP_NATIVE_BUSINESS_CONFIG_SCHEMA:MFP_NATIVE_SECURITY_CONFIG_SCHEMA,storeId:active.storeId,sourceRevision:active.revision,sourceFingerprint:active.fingerprint,publishedAt:active.publishedAt,adminFingerprint:active.adminFingerprint,payloadJson:JSON.stringify(payload)} as const;
  return Object.freeze({...base,digest:await nativeProjectionDigest(base)});
}
