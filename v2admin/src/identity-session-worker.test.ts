import {describe,expect,it} from 'vitest';
import {createStaffPinVerifier} from '../../contracts/staff-auth-v1.ts';
import {
  AdminSyncStore,
  MFK_WEB_SESSION_COOKIE,
  MFK_WEB_SESSION_MAX_AGE_SECONDS,
  identityMutationAllowed,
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
  }};
  return{values,verifier,state,store:new AdminSyncStore(state as any,{})};
}

const authHeaders={
  origin:'https://admin.morefunos.com',
  'sec-fetch-site':'same-origin',
  'x-mfk-csrf':'MFK_IDENTITY_V1',
  'content-type':'application/json',
};

async function login(harness:Awaited<ReturnType<typeof runtime>>,loginId='owner'){
  const challengeResponse=await harness.store.fetch(new Request('https://internal/identity/admin/auth/challenge',{
    method:'POST',headers:authHeaders,body:JSON.stringify({loginId}),
  }));
  const challenge=await challengeResponse.json() as any;
  const message='MFK_IDENTITY_ADMIN_LOGIN_V1\n'+challenge.challengeId+'\n'+loginId+'\n'+challenge.nonce;
  const proofHex=await proof(harness.verifier.hashHex,message);
  const response=await harness.store.fetch(new Request('https://internal/identity/admin/auth/verify',{
    method:'POST',headers:authHeaders,body:JSON.stringify({loginId,challengeId:challenge.challengeId,proofHex,deviceId:'admin-browser-1'}),
  }));
  return{challengeResponse,response,body:await response.json() as any,cookie:String(response.headers.get('set-cookie')||'').split(';')[0]};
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
});
