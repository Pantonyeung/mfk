export const MFK_IDENTITY_SESSION_SCHEMA='MFK_IDENTITY_SESSION_V1' as const;
export const MFK_SINGLE_STORE_ID='MF01' as const;
export const MFK_WEB_SESSION_MAX_LIFETIME_MS=24*60*60*1000;

export const MFK_IDENTITY_SESSION_ROLES=Object.freeze([
  'ADMIN',
  'OWNER_READ_ONLY',
  'MFP_OPERATOR',
  'CUSTOMER',
] as const);

export type IdentitySessionRole=typeof MFK_IDENTITY_SESSION_ROLES[number];
export type IdentitySessionState='AUTHENTICATED'|'EXPIRED'|'REVOKED'|'UNAUTHORIZED'|'UNKNOWN';

export interface IdentitySessionView{
  readonly schema:typeof MFK_IDENTITY_SESSION_SCHEMA;
  readonly state:'AUTHENTICATED';
  readonly actorId:string;
  readonly displayName:string;
  readonly role:IdentitySessionRole;
  readonly deviceId:string;
  readonly storeId:typeof MFK_SINGLE_STORE_ID;
  readonly scope:'STORE';
  readonly issuedAt:string;
  readonly expiresAt:string;
}

const VIEW_FIELDS=new Set([
  'schema',
  'state',
  'actorId',
  'displayName',
  'role',
  'deviceId',
  'storeId',
  'scope',
  'issuedAt',
  'expiresAt',
]);

function record(value:unknown):Record<string,unknown>{
  if(!value||typeof value!=='object'||Array.isArray(value))throw new Error('IDENTITY_SESSION_VIEW_INVALID');
  return value as Record<string,unknown>;
}

function text(value:unknown,code:string,max=160){
  if(typeof value!=='string'||!value.trim()||value!==value.trim()||value.length>max)throw new Error(code);
  return value;
}

function timestamp(value:unknown){
  const normalized=text(value,'IDENTITY_SESSION_TIME_INVALID');
  const parsed=Date.parse(normalized);
  if(!Number.isFinite(parsed))throw new Error('IDENTITY_SESSION_TIME_INVALID');
  return {normalized,parsed};
}

export function validateIdentitySessionView(input:unknown):IdentitySessionView{
  const value=record(input);
  if(Object.keys(value).some(field=>!VIEW_FIELDS.has(field)))throw new Error('IDENTITY_SESSION_FIELD_FORBIDDEN');
  if(value.schema!==MFK_IDENTITY_SESSION_SCHEMA)throw new Error('IDENTITY_SESSION_SCHEMA_UNSUPPORTED');
  if(value.state!=='AUTHENTICATED')throw new Error('IDENTITY_SESSION_STATE_INVALID');
  if(!MFK_IDENTITY_SESSION_ROLES.includes(value.role as IdentitySessionRole))throw new Error('IDENTITY_SESSION_ROLE_INVALID');
  if(value.storeId!==MFK_SINGLE_STORE_ID)throw new Error('IDENTITY_SESSION_STORE_INVALID');
  if(value.scope!=='STORE')throw new Error('IDENTITY_SESSION_SCOPE_INVALID');
  const actorId=text(value.actorId,'IDENTITY_SESSION_ACTOR_INVALID');
  const displayName=text(value.displayName,'IDENTITY_SESSION_DISPLAY_NAME_INVALID');
  const deviceId=text(value.deviceId,'IDENTITY_SESSION_DEVICE_INVALID');
  const issuedAt=timestamp(value.issuedAt);
  const expiresAt=timestamp(value.expiresAt);
  const lifetime=expiresAt.parsed-issuedAt.parsed;
  if(lifetime<=0||lifetime>MFK_WEB_SESSION_MAX_LIFETIME_MS)throw new Error('IDENTITY_SESSION_LIFETIME_INVALID');
  return Object.freeze({
    schema:MFK_IDENTITY_SESSION_SCHEMA,
    state:'AUTHENTICATED',
    actorId,
    displayName,
    role:value.role as IdentitySessionRole,
    deviceId,
    storeId:MFK_SINGLE_STORE_ID,
    scope:'STORE',
    issuedAt:issuedAt.normalized,
    expiresAt:expiresAt.normalized,
  });
}
