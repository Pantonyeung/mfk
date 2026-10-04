import {describe,expect,it} from 'vitest';
import {createStaffPinVerifier} from '../../contracts/staff-auth-v1.ts';
import worker from '../worker.ts';
import {
  AdminSyncStore,
  MFK_WEB_SESSION_COOKIE,
  MFK_WEB_SESSION_MAX_AGE_SECONDS,
  MFK_REMEMBER_COOKIE,
  MFK_REMEMBER_MAX_AGE_SECONDS,
  identityMutationAllowed,
  rememberedDeviceClearCookie,
  rememberedDeviceSetCookie,
  identitySessionClearCookie,
  identitySessionSetCookie,
} from '../worker.ts';

describe('MFK identity Web Session transport',()=>{
  it('issues a host-only 24-hour HttpOnly cookie',()=>{
    expect(MFK_WEB_SESSION_COOKIE).toBe('__Host-mfk_session');
    expect(MFK_WEB_SESSION_MAX_AGE_SECONDS).toBe(86400);
    const cookie=identitySessionSetCookie('opaque-token');
    expect(cookie).toContain('__Host-mfk_session=opaque-token');
    expect(cookie).toContain('Path=/');
    expect(cookie).toContain('Max-Age=86400');
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('Secure');
    expect(cookie).toContain('SameSite=Lax');
    expect(cookie).not.toContain('Domain=');
  });

  it('expires the same cookie without exposing a credential value',()=>{
    const cookie=identitySessionClearCookie();
    expect(cookie).toContain('__Host-mfk_session=');
    expect(cookie).toContain('Max-Age=0');
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('Secure');
    expect(cookie).not.toContain('Domain=');
  });

  it('allows identity mutations only from the canonical Admin origin',()=>{
    expect(identityMutationAllowed(new Request('https://internal/identity/admin/auth/verify',{
      method:'POST',headers:{origin:'https://admin.morefunos.com','sec-fetch-site':'same-origin','x-mfk-csrf':'MFK_IDENTITY_V1'},
    }))).toBe(true);
    expect(identityMutationAllowed(new Request('https://internal/identity/admin/auth/verify',{
      method:'POST',headers:{origin:'https://evil.example','sec-fetch-site':'cross-site'},
    }))).toBe(false);
  });
});

describe('MFK remembered-device transport',()=>{
  it('uses a separate host-only 90-day HttpOnly cookie',()=>{
    expect(MFK_REMEMBER_COOKIE).toBe('__Host-mfk_remember');
    expect(MFK_REMEMBER_MAX_AGE_SECONDS).toBe(90*24*60*60);
    const cookie=rememberedDeviceSetCookie('remember-token');
    expect(cookie).toContain('__Host-mfk_remember=remember-token');
    expect(cookie).toContain('Path=/');
    expect(cookie).toContain('Max-Age=7776000');
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('Secure');
    expect(cookie).toContain('SameSite=Lax');
    expect(cookie).not.toContain('Domain=');
    expect(rememberedDeviceClearCookie()).toContain('Max-Age=0');
  });
});

function hex(bytes:ArrayBuffer){
  return [...new Uint8Array(bytes)].map(value=>value.toString(16).padStart(2,'0')).join('');
}

async function proof(hashHex:string,message:string){
  const keyBytes=new Uint8Array(hashHex.match(/../g)!.map(value=>Number.parseInt(value,16)));
  const key=await crypto.subtle.importKey('raw',keyBytes,{name:'HMAC',hash:'SHA-256'},false,['sign']);
  return hex(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(message)));
}

async function runtime(){
  const verifier=await createStaffPinVerifier('2468');
  const values=new Map<string,any>([['active',{
    revision:7,
    fingerprint:'active-fingerprint',
    snapshot:{staffAuth:{staff:[{
      staffId:'owner-1',loginId:'owner',name:'Owner',role:'OWNER',scope:'STORE',active:true,adminLogin:true,
      permissions:['PUBLISH_CONFIG'],pinVerifier:verifier,
    }]}},
  }]]);
  const state={storage:{
    get:async(key:string)=>values.get(key),
    put:async(key:string,value:unknown)=>{values.set(key,value);},
    delete:async(key:string)=>{values.delete(key);},
    list:async({prefix}:{prefix:string})=>new Map([...values].filter(([key])=>key.startsWith(prefix))),
  },getWebSockets:()=>[]};
  return{values,verifier,state,store:new AdminSyncStore(state as any,{})};
}

const authHeaders={
  origin:'https://admin.morefunos.com',
  'sec-fetch-site':'same-origin',
  'x-mfk-csrf':'MFK_IDENTITY_V1',
  'content-type':'application/json',
};

const ownerAuthHeaders={
  origin:'https://owner.morefunos.com',
  'sec-fetch-site':'same-site',
  'x-mfk-csrf':'MFK_IDENTITY_V1',
  'content-type':'application/json',
};

async function login(harness:Awaited<ReturnType<typeof runtime>>,loginId='owner',rememberDevice=false){
  const challengeResponse=await harness.store.fetch(new Request('https://internal/identity/admin/auth/challenge',{
    method:'POST',headers:authHeaders,body:JSON.stringify({loginId}),
  }));
  const challenge=await challengeResponse.json() as any;
  const message='MFK_IDENTITY_ADMIN_LOGIN_V1\n'+challenge.challengeId+'\n'+loginId+'\n'+challenge.nonce;
  const proofHex=await proof(harness.verifier.hashHex,message);
  const response=await harness.store.fetch(new Request('https://internal/identity/admin/auth/verify',{
    method:'POST',headers:authHeaders,body:JSON.stringify({loginId,challengeId:challenge.challengeId,proofHex,deviceId:'admin-browser-1',rememberDevice}),
  }));
  return{challengeResponse,response,body:await response.json() as any,cookie:String(response.headers.get('set-cookie')||'').split(';')[0]};
}

async function loginOwner(harness:Awaited<ReturnType<typeof runtime>>,overrides:Record<string,unknown>={}){
  const loginId='owner';
  const challengeResponse=await harness.store.fetch(new Request('https://internal/owner/auth/challenge',{
    method:'POST',headers:ownerAuthHeaders,body:JSON.stringify({loginId}),
  }));
  const challenge=await challengeResponse.json() as any;
  const message='MFK_OWNER_LOGIN_V1\n'+challenge.challengeId+'\n'+loginId+'\n'+challenge.nonce;
  const proofHex=await proof(harness.verifier.hashHex,message);
  const response=await harness.store.fetch(new Request('https://internal/owner/auth/verify',{
    method:'POST',headers:ownerAuthHeaders,
    body:JSON.stringify({loginId,challengeId:challenge.challengeId,proofHex,deviceId:'owner-browser-1',...overrides}),
  }));
  return{challengeResponse,response,body:await response.json() as any,cookie:responseCookie(response,MFK_WEB_SESSION_COOKIE)};
}

function responseCookie(response:Response,name:string){
  const values=typeof (response.headers as any).getSetCookie==='function'
    ?(response.headers as any).getSetCookie() as string[]
    :[String(response.headers.get('set-cookie')||'')];
  const match=values.flatMap(value=>value.split(/,\s*(?=__Host-)/)).find(value=>value.startsWith(name+'='));
  return String(match||'').split(';')[0];
}

describe('MFK canonical Admin identity session',()=>{
  it('stores only a hash, returns a safe view, rotates login tokens and expires after 24 hours',async()=>{
    const harness=await runtime();
    const first=await login(harness);
    expect(first.challengeResponse.status).toBe(201);
    expect(first.response.status).toBe(201);
    expect(first.body).toMatchObject({schema:'MFK_IDENTITY_SESSION_V1',state:'AUTHENTICATED',actorId:'owner-1',role:'ADMIN',storeId:'MF01',scope:'STORE'});
    expect(first.body).not.toHaveProperty('sessionToken');
    expect(first.body).not.toHaveProperty('permissions');
    const rawToken=decodeURIComponent(first.cookie.split('=')[1]!);
    const sessionKeys=[...harness.values.keys()].filter(key=>key.startsWith('identity:session:'));
    expect(sessionKeys).toHaveLength(1);
    expect(sessionKeys[0]).not.toContain(rawToken);
    expect(JSON.stringify(harness.values.get(sessionKeys[0]!))).not.toContain(rawToken);
    expect(Date.parse(first.body.expiresAt)-Date.parse(first.body.issuedAt)).toBe(24*60*60*1000);

    const readback=await harness.store.fetch(new Request('https://internal/identity/admin/auth/session',{headers:{cookie:first.cookie}}));
    expect(readback.status).toBe(200);
    expect(await readback.json()).toEqual(first.body);

    const second=await login(harness);
    expect(second.cookie).not.toBe(first.cookie);

    const firstRecord=harness.values.get(sessionKeys[0]!);
    harness.values.set(sessionKeys[0]!,{...firstRecord,expiresAt:'2020-01-01T00:00:00.000Z'});
    const expired=await harness.store.fetch(new Request('https://internal/identity/admin/auth/session',{headers:{cookie:first.cookie}}));
    expect(expired.status).toBe(401);
    expect(harness.values.has(sessionKeys[0]!)).toBe(false);
  });

  it('revokes the server record and expires the cookie on logout',async()=>{
    const harness=await runtime();
    const current=await login(harness);
    const sessionKey=[...harness.values.keys()].find(key=>key.startsWith('identity:session:'))!;
    const response=await harness.store.fetch(new Request('https://internal/identity/admin/auth/session',{
      method:'POST',headers:{...authHeaders,cookie:current.cookie},
    }));
    expect(response.status).toBe(200);
    expect(response.headers.get('set-cookie')).toContain('Max-Age=0');
    expect(harness.values.has(sessionKey)).toBe(false);
  });

  it('uses generic auth failures and a shared persistent login rate limit',async()=>{
    const harness=await runtime();
    const unknownChallenge=await harness.store.fetch(new Request('https://internal/identity/admin/auth/challenge',{
      method:'POST',headers:authHeaders,body:JSON.stringify({loginId:'missing'}),
    }));
    expect(unknownChallenge.status).toBe(201);
    const unknown=await unknownChallenge.json() as any;
    const failed=await harness.store.fetch(new Request('https://internal/identity/admin/auth/verify',{
      method:'POST',headers:authHeaders,body:JSON.stringify({loginId:'missing',challengeId:unknown.challengeId,proofHex:'0'.repeat(64),deviceId:'admin-browser-1'}),
    }));
    expect(await failed.json()).toEqual({code:'AUTH_UNAUTHORIZED'});

    const reopened=new AdminSyncStore(harness.state as any,{});
    let last:Response|undefined;
    for(let index=0;index<10;index++)last=await reopened.fetch(new Request('https://internal/identity/admin/auth/challenge',{
      method:'POST',headers:authHeaders,body:JSON.stringify({loginId:'rate-limited'}),
    }));
    expect(last?.status).toBe(429);
    expect(await last?.json()).toEqual({code:'AUTH_RETRY_LATER'});
  });

  it('fails mutation closed without the CSRF header',async()=>{
    const harness=await runtime();
    const response=await harness.store.fetch(new Request('https://internal/identity/admin/auth/challenge',{
      method:'POST',headers:{origin:'https://admin.morefunos.com','sec-fetch-site':'same-origin','content-type':'application/json'},body:JSON.stringify({loginId:'owner'}),
    }));
    expect(response.status).toBe(403);
  });

  it('bridges the canonical cookie session into existing Admin browser reads',async()=>{
    const harness=await runtime();
    const current=await login(harness);
    const response=await harness.store.fetch(new Request('https://internal/admin-browser/active',{headers:{cookie:current.cookie}}));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({revision:7,fingerprint:'active-fingerprint'});
  });

  it('offers explicit Continue, rotates the remembered credential, and rejects replay',async()=>{
    const harness=await runtime();
    const initial=await login(harness,'owner',true);
    const remembered=responseCookie(initial.response,MFK_REMEMBER_COOKIE);
    expect(remembered).toContain('__Host-mfk_remember=');
    const rememberKeys=[...harness.values.keys()].filter(key=>key.startsWith('identity:remember:'));
    expect(rememberKeys).toHaveLength(1);
    const rawRemember=decodeURIComponent(remembered.split('=')[1]!);
    expect(rememberKeys[0]).not.toContain(rawRemember);
    expect(JSON.stringify(harness.values.get(rememberKeys[0]!))).not.toContain(rawRemember);
    const record=harness.values.get(rememberKeys[0]!);
    expect(Date.parse(record.expiresAt)-Date.parse(record.issuedAt)).toBe(90*24*60*60*1000);

    const available=await harness.store.fetch(new Request('https://internal/identity/admin/auth/remembered-device',{headers:{cookie:remembered}}));
    expect(available.status).toBe(200);
    const availableBody=await available.json() as any;
    expect(availableBody).toMatchObject({state:'CONTINUE_AVAILABLE',actorId:'owner-1',displayName:'Owner',deviceId:'admin-browser-1'});
    expect(availableBody).not.toHaveProperty('credential');

    const continued=await harness.store.fetch(new Request('https://internal/identity/admin/auth/remembered-device',{
      method:'POST',headers:{...authHeaders,cookie:remembered},body:JSON.stringify({deviceId:'admin-browser-1'}),
    }));
    expect(continued.status).toBe(201);
    const rotated=responseCookie(continued,MFK_REMEMBER_COOKIE);
    expect(rotated).toContain('__Host-mfk_remember=');
    expect(rotated).not.toBe(remembered);
    expect(harness.values.has(rememberKeys[0]!)).toBe(false);

    const replay=await harness.store.fetch(new Request('https://internal/identity/admin/auth/remembered-device',{
      method:'POST',headers:{...authHeaders,cookie:remembered},body:JSON.stringify({deviceId:'admin-browser-1'}),
    }));
    expect(replay.status).toBe(401);
  });

  it('cannot use remembered credential for a protected mutation',async()=>{
    const harness=await runtime();
    const initial=await login(harness,'owner',true);
    const remembered=responseCookie(initial.response,MFK_REMEMBER_COOKIE);
    const response=await harness.store.fetch(new Request('https://internal/identity/admin/authorize-mutation',{
      method:'POST',headers:{...authHeaders,cookie:remembered},
    }));
    expect(response.status).toBe(401);
  });

  it('forgets the device and revokes remembered credentials after actor authority changes',async()=>{
    const harness=await runtime();
    const initial=await login(harness,'owner',true);
    const remembered=responseCookie(initial.response,MFK_REMEMBER_COOKIE);
    const forgot=await harness.store.fetch(new Request('https://internal/identity/admin/auth/remembered-device',{
      method:'DELETE',headers:{...authHeaders,cookie:remembered},
    }));
    expect(forgot.status).toBe(200);
    expect(forgot.headers.get('set-cookie')).toContain('Max-Age=0');
    const afterForget=await harness.store.fetch(new Request('https://internal/identity/admin/auth/remembered-device',{headers:{cookie:remembered}}));
    expect(afterForget.status).toBe(401);

    const next=await login(harness,'owner',true);
    const nextRemembered=responseCookie(next.response,MFK_REMEMBER_COOKIE);
    const active=harness.values.get('active');
    active.snapshot.staffAuth.staff[0].adminLogin=false;
    const revoked=await harness.store.fetch(new Request('https://internal/identity/admin/auth/remembered-device',{headers:{cookie:nextRemembered}}));
    expect(revoked.status).toBe(401);
  });

  it.each([
    ['actor disabled',(staff:any)=>{staff.active=false;}],
    ['credential changed',(staff:any)=>{staff.pinVerifier={...staff.pinVerifier,hashHex:'f'.repeat(64)};}],
    ['role changed',(staff:any)=>{staff.role='STAFF';}],
  ])('revokes the remembered record when %s',async(_label,change)=>{
    const harness=await runtime();
    const initial=await login(harness,'owner',true);
    const remembered=responseCookie(initial.response,MFK_REMEMBER_COOKIE);
    change(harness.values.get('active').snapshot.staffAuth.staff[0]);
    const response=await harness.store.fetch(new Request('https://internal/identity/admin/auth/remembered-device',{headers:{cookie:remembered}}));
    expect(response.status).toBe(401);
    expect([...harness.values.keys()].filter(key=>key.startsWith('identity:remember:'))).toHaveLength(0);
  });
});

describe('MFK canonical Owner read-only session',()=>{
  it('uses generic auth failures and requires the Owner CSRF boundary',async()=>{
    const harness=await runtime();
    const challengeResponse=await harness.store.fetch(new Request('https://internal/owner/auth/challenge',{
      method:'POST',headers:ownerAuthHeaders,body:JSON.stringify({loginId:'missing'}),
    }));
    expect(challengeResponse.status).toBe(201);
    const challenge=await challengeResponse.json() as any;
    const failed=await harness.store.fetch(new Request('https://internal/owner/auth/verify',{
      method:'POST',headers:ownerAuthHeaders,
      body:JSON.stringify({loginId:'missing',challengeId:challenge.challengeId,proofHex:'0'.repeat(64),deviceId:'owner-browser-1'}),
    }));
    expect(failed.status).toBe(401);
    expect(await failed.json()).toEqual({code:'AUTH_UNAUTHORIZED'});

    const noCsrf=await harness.store.fetch(new Request('https://internal/owner/auth/challenge',{
      method:'POST',headers:{origin:'https://owner.morefunos.com','content-type':'application/json'},body:JSON.stringify({loginId:'owner'}),
    }));
    expect(noCsrf.status).toBe(403);
  });

  it('returns a 24-hour safe view fixed to OWNER_READ_ONLY and ignores client role or store claims',async()=>{
    const harness=await runtime();
    const current=await loginOwner(harness,{role:'ADMIN',storeId:'OTHER',permissions:['PUBLISH_CONFIG']});
    expect(current.challengeResponse.status).toBe(201);
    expect(current.response.status).toBe(201);
    expect(current.body).toMatchObject({
      schema:'MFK_IDENTITY_SESSION_V1',state:'AUTHENTICATED',actorId:'owner-1',displayName:'Owner',
      role:'OWNER_READ_ONLY',deviceId:'owner-browser-1',storeId:'MF01',scope:'STORE',
    });
    expect(current.body).not.toHaveProperty('sessionToken');
    expect(current.body).not.toHaveProperty('permissions');
    expect(current.cookie).toContain('__Host-mfk_session=');
    expect(Date.parse(current.body.expiresAt)-Date.parse(current.body.issuedAt)).toBe(24*60*60*1000);
    const rawToken=decodeURIComponent(current.cookie.split('=')[1]!);
    const sessionKeys=[...harness.values.keys()].filter(key=>key.startsWith('identity:session:'));
    expect(sessionKeys).toHaveLength(1);
    expect(sessionKeys[0]).not.toContain(rawToken);
    expect(JSON.stringify(harness.values.get(sessionKeys[0]!))).not.toContain(rawToken);

    const readback=await harness.store.fetch(new Request('https://internal/owner/auth/session',{headers:{cookie:current.cookie}}));
    expect(readback.status).toBe(200);
    expect(await readback.json()).toEqual(current.body);

    const legacyHeader=await harness.store.fetch(new Request('https://internal/owner/auth/session',{headers:{'x-mfk-owner-session':rawToken}}));
    expect(legacyHeader.status).toBe(401);
  });

  it.each([
    '/owner/snapshot',
    '/owner/channels',
    '/owner/sellability',
    '/owner/planning?monthKey=2026-10',
  ])('allows authenticated Owner read route %s',async path=>{
    const harness=await runtime();
    const current=await loginOwner(harness);
    const response=await harness.store.fetch(new Request('https://internal'+path,{headers:{cookie:current.cookie}}));
    expect(response.status).toBe(200);
  });

  it.each([
    ['POST','/owner/sellability'],
    ['POST','/owner/planning'],
    ['POST','/identity/admin/authorize-mutation'],
    ['POST','/admin-browser/versions/rollback?storeId=MF01'],
    ['PUT','/admin-browser/draft?storeId=MF01'],
    ['DELETE','/admin-browser/draft?storeId=MF01'],
    ['POST','/admin-browser/draft/products?storeId=MF01'],
    ['POST','/admin-browser/draft/publish?storeId=MF01'],
    ['POST','/admin-browser/publish?storeId=MF01'],
    ['POST','/publish'],
    ['POST','/refunds'],
  ] as const)('rejects Owner mutation %s %s before parsing client authority claims',async(method,path)=>{
    const harness=await runtime();
    const current=await loginOwner(harness);
    const response=await harness.store.fetch(new Request('https://internal'+path,{
      method,
      headers:{...ownerAuthHeaders,cookie:current.cookie},
      body:JSON.stringify({role:'ADMIN',storeId:'OTHER',permissions:['PUBLISH_CONFIG']}),
    }));
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({code:'OWNER_READ_ONLY'});
  });
});

describe('MFK Owner public route single-store boundary',()=>{
  it('rejects a client-selected non-MF01 store before Durable Object routing',async()=>{
    let routed=false;
    const env={ADMIN_SYNC:{
      idFromName:()=>{routed=true;return 'unexpected-id';},
      get:()=>({fetch:async()=>new Response('{}',{status:200})}),
    }};
    const response=await worker.fetch(new Request('https://admin.morefunos.com/api/owner/snapshot?storeId=OTHER',{
      headers:{origin:'https://owner.morefunos.com'},
    }),env as any);
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({code:'OWNER_STORE_FORBIDDEN'});
    expect(routed).toBe(false);
  });
});
