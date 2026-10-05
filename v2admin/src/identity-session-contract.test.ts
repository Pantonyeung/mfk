import {describe,expect,it} from 'vitest';
import {
  MFK_IDENTITY_SESSION_SCHEMA,
  MFK_SINGLE_STORE_ID,
  MFK_WEB_SESSION_MAX_LIFETIME_MS,
  validateIdentitySessionView,
} from '../../contracts/identity-session-v1.ts';

const issuedAt='2026-10-04T01:00:00.000Z';
const expiresAt='2026-10-05T01:00:00.000Z';

function validView(role:'ADMIN'|'OWNER_READ_ONLY'|'MFP_OPERATOR'|'CUSTOMER'='ADMIN'){
  return {
    schema:MFK_IDENTITY_SESSION_SCHEMA,
    state:'AUTHENTICATED',
    actorId:'actor-1',
    displayName:'店員甲',
    role,
    deviceId:'device-1',
    storeId:MFK_SINGLE_STORE_ID,
    scope:'STORE',
    issuedAt,
    expiresAt,
  };
}

describe('MFK single-store identity session contract',()=>{
  it('accepts only the four launch roles on MF01 for at most 24 hours',()=>{
    expect(MFK_WEB_SESSION_MAX_LIFETIME_MS).toBe(24*60*60*1000);
    for(const role of ['ADMIN','OWNER_READ_ONLY','MFP_OPERATOR','CUSTOMER'] as const){
      expect(validateIdentitySessionView(validView(role))).toMatchObject({
        role,
        storeId:'MF01',
        scope:'STORE',
        issuedAt,
        expiresAt,
      });
    }
  });

  it.each([
    [{...validView(),role:'OWNER'},'IDENTITY_SESSION_ROLE_INVALID'],
    [{...validView(),storeId:'MF02'},'IDENTITY_SESSION_STORE_INVALID'],
    [{...validView(),scope:'MULTI_STORE'},'IDENTITY_SESSION_SCOPE_INVALID'],
    [{...validView(),issuedAt:'not-a-time'},'IDENTITY_SESSION_TIME_INVALID'],
    [{...validView(),expiresAt:'2026-10-05T01:00:00.001Z'},'IDENTITY_SESSION_LIFETIME_INVALID'],
  ])('fails closed for unsupported role, store, scope or lifetime', (input,code)=>{
    expect(()=>validateIdentitySessionView(input)).toThrow(code);
  });

  it.each([
    'sessionToken',
    'token',
    'password',
    'pin',
    'proof',
    'cookie',
    'cookieValue',
    'rememberedCredential',
    'staffSessionRef',
  ])('rejects credential-shaped field %s instead of leaking it into the safe view',(field)=>{
    expect(()=>validateIdentitySessionView({...validView(),[field]:'secret'}))
      .toThrow('IDENTITY_SESSION_FIELD_FORBIDDEN');
  });
});
