import {validateMfkAdminConfigEnvelope} from './admin-config-sync-v1.ts';

export const MFK_ADMIN_BROWSER_ACTIVE_READBACK_SCHEMA='MFK_ADMIN_BROWSER_ACTIVE_READBACK_V1' as const;

export interface MfkAdminBrowserActiveReadback{
  readonly schema:typeof MFK_ADMIN_BROWSER_ACTIVE_READBACK_SCHEMA;
  readonly storeId:string;
  readonly revision:number;
  readonly sourceRevision:number;
  readonly publishedAt:string;
  readonly adminFingerprint:string;
  readonly fingerprint:string;
  readonly sourceFingerprint:string;
  readonly snapshot:Readonly<Record<string,unknown>>;
}

const PRIVATE_KEY=/(?:pinVerifier|hashHex|saltHex|credential(?:Hash)?|providerSecret(?:s)?|adminSecret(?:s)?|password|privateKey|apiKey|accessToken|refreshToken)/i;

export function browserSafeAdminActiveReadback(active:unknown):MfkAdminBrowserActiveReadback{
  const canonical=validateMfkAdminConfigEnvelope(active);
  const project=(value:unknown):unknown=>{
    if(Array.isArray(value))return value.map(project);
    if(!value||typeof value!=='object')return value;
    const output:Record<string,unknown>={};
    for(const [key,item] of Object.entries(value)){
      if(PRIVATE_KEY.test(key))continue;
      output[key]=project(item);
    }
    return output;
  };
  return Object.freeze({
    schema:MFK_ADMIN_BROWSER_ACTIVE_READBACK_SCHEMA,
    storeId:canonical.storeId,
    revision:canonical.revision,
    sourceRevision:canonical.revision,
    publishedAt:canonical.publishedAt,
    adminFingerprint:canonical.adminFingerprint,
    fingerprint:canonical.fingerprint,
    sourceFingerprint:canonical.fingerprint,
    snapshot:project(canonical.snapshot) as Readonly<Record<string,unknown>>,
  });
}

function object(value:unknown,code:string):Record<string,unknown>{
  if(!value||typeof value!=='object'||Array.isArray(value))throw new Error(code);
  return value as Record<string,unknown>;
}
function text(value:unknown,code:string,max=200){
  if(typeof value!=='string')throw new Error(code);
  const v=value.trim();
  if(!v||v.length>max)throw new Error(code);
  return v;
}
function revision(value:unknown,code:string){
  const n=Number(value);
  if(!Number.isSafeInteger(n)||n<1)throw new Error(code);
  return n;
}
function assertBrowserSafe(value:unknown,path='root'){
  if(Array.isArray(value)){
    value.forEach((item,index)=>assertBrowserSafe(item,path+'['+index+']'));
    return;
  }
  if(!value||typeof value!=='object')return;
  for(const [key,item] of Object.entries(value as Record<string,unknown>)){
    if(PRIVATE_KEY.test(key))throw new Error('ADMIN_BROWSER_ACTIVE_PRIVATE_FIELD_REJECTED:'+path+'.'+key);
    assertBrowserSafe(item,path+'.'+key);
  }
}

export function validateMfkAdminBrowserActiveReadback(input:unknown):MfkAdminBrowserActiveReadback{
  const row=object(input,'ADMIN_BROWSER_ACTIVE_READBACK_INVALID');
  if(row.schema!==MFK_ADMIN_BROWSER_ACTIVE_READBACK_SCHEMA)throw new Error('ADMIN_BROWSER_ACTIVE_SCHEMA_UNSUPPORTED');
  const storeId=text(row.storeId,'ADMIN_BROWSER_ACTIVE_STORE_ID_INVALID',64);
  const sourceRevision=revision(row.sourceRevision,'ADMIN_BROWSER_ACTIVE_SOURCE_REVISION_INVALID');
  const revisionAlias=revision(row.revision,'ADMIN_BROWSER_ACTIVE_REVISION_INVALID');
  if(revisionAlias!==sourceRevision)throw new Error('ADMIN_BROWSER_ACTIVE_REVISION_ALIAS_MISMATCH');
  const publishedAt=text(row.publishedAt,'ADMIN_BROWSER_ACTIVE_PUBLISHED_AT_INVALID',64);
  if(!Number.isFinite(Date.parse(publishedAt)))throw new Error('ADMIN_BROWSER_ACTIVE_PUBLISHED_AT_INVALID');
  const adminFingerprint=text(row.adminFingerprint,'ADMIN_BROWSER_ACTIVE_ADMIN_FINGERPRINT_INVALID',128);
  const sourceFingerprint=text(row.sourceFingerprint,'ADMIN_BROWSER_ACTIVE_SOURCE_FINGERPRINT_INVALID',128);
  const fingerprintAlias=text(row.fingerprint,'ADMIN_BROWSER_ACTIVE_FINGERPRINT_INVALID',128);
  if(fingerprintAlias!==sourceFingerprint)throw new Error('ADMIN_BROWSER_ACTIVE_FINGERPRINT_ALIAS_MISMATCH');
  const snapshot=object(row.snapshot,'ADMIN_BROWSER_ACTIVE_SNAPSHOT_INVALID');
  if(!snapshot.catalog)throw new Error('ADMIN_BROWSER_ACTIVE_CATALOG_REQUIRED');
  assertBrowserSafe(snapshot,'snapshot');
  return Object.freeze({
    schema:MFK_ADMIN_BROWSER_ACTIVE_READBACK_SCHEMA,
    storeId,
    revision:sourceRevision,
    sourceRevision,
    publishedAt,
    adminFingerprint,
    fingerprint:sourceFingerprint,
    sourceFingerprint,
    snapshot,
  });
}
