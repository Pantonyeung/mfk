import {afterEach,describe,expect,it,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {
  continueV3Admin,
  fetchWithV3AdminSessionReadback,
  loginV3Admin,
  logoutV3Admin,
  readRememberedV3AdminDevice,
  refreshV3AdminSession,
  subscribeV3AdminSession,
} from './auth.ts';
import {MFK_IDENTITY_SESSION_SCHEMA} from '../../contracts/identity-session-v1.ts';

const session=()=>({
  schema:MFK_IDENTITY_SESSION_SCHEMA,
  state:'AUTHENTICATED' as const,
  actorId:'admin-1',
  displayName:'店主',
  role:'ADMIN' as const,
  deviceId:'admin-test-device',
  storeId:'MF01' as const,
  scope:'STORE' as const,
  issuedAt:'2026-10-05T01:00:00.000Z',
  expiresAt:'2026-10-06T01:00:00.000Z',
});

function storage(initial='admin-test-device'){
  let value=initial;
  return{
    getItem:vi.fn(()=>value||null),
    setItem:vi.fn((_key:string,next:string)=>{value=next;}),
    removeItem:vi.fn(()=>{value='';}),
  };
}

afterEach(()=>{
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Admin V3 C50 cookie session',()=>{
  it('logs in through the identity endpoints and confirms the HttpOnly-cookie session by readback',async()=>{
    vi.stubGlobal('localStorage',storage());
    const fetcher=vi.fn(async(input:RequestInfo|URL,init?:RequestInit)=>{
      const url=String(input);
      if(url.includes('/challenge'))return new Response(JSON.stringify({
        challengeId:'challenge-1',nonce:'nonce-1',saltHex:'ab'.repeat(16),iterations:100000,
      }),{status:201});
      if(url.includes('/verify'))return new Response(JSON.stringify(session()),{status:201});
      if(url.includes('/session'))return new Response(JSON.stringify(session()),{status:200});
      throw new Error('UNEXPECTED_URL:'+url+':'+String(init?.method));
    });
    vi.stubGlobal('fetch',fetcher);

    const result=await loginV3Admin('owner','1234',true);
    expect(result).toEqual(session());
    expect(fetcher.mock.calls.map(([url])=>String(url))).toEqual([
      '/api/identity/admin/auth/challenge?storeId=MF01',
      '/api/identity/admin/auth/verify?storeId=MF01',
      '/api/identity/admin/auth/session?storeId=MF01',
    ]);
    for(const [,init] of fetcher.mock.calls)expect(init?.credentials).toBe('include');
    const verify=fetcher.mock.calls[1][1] as RequestInit;
    expect(verify.headers).toMatchObject({'content-type':'application/json','x-mfk-csrf':'MFK_IDENTITY_V1'});
    expect(JSON.parse(String(verify.body))).toMatchObject({
      loginId:'owner',challengeId:'challenge-1',deviceId:'admin-test-device',rememberDevice:true,
    });
    expect(JSON.stringify(result)).not.toMatch(/token|password|pin|proof|cookie/i);
  });

  it('restores and rotates a remembered device without exposing its credential',async()=>{
    vi.stubGlobal('localStorage',storage());
    const remembered={state:'CONTINUE_AVAILABLE',actorId:'admin-1',displayName:'店主',deviceId:'admin-test-device',storeId:'MF01',expiresAt:'2027-01-03T01:00:00.000Z'};
    const fetcher=vi.fn(async(input:RequestInfo|URL,init?:RequestInit)=>{
      const url=String(input);
      if(url.includes('/remembered-device')&&init?.method==='GET')return new Response(JSON.stringify(remembered));
      if(url.includes('/remembered-device')&&init?.method==='POST')return new Response(JSON.stringify(session()),{status:201});
      if(url.includes('/session'))return new Response(JSON.stringify(session()));
      throw new Error('UNEXPECTED_URL:'+url);
    });
    vi.stubGlobal('fetch',fetcher);

    const available=await readRememberedV3AdminDevice();
    expect(available).toEqual(remembered);
    expect(await continueV3Admin(available!)).toEqual(session());
    expect(JSON.parse(String(fetcher.mock.calls[1][1]?.body))).toEqual({deviceId:'admin-test-device'});
    expect(JSON.stringify(available)).not.toMatch(/token|secret|credential|cookie/i);
  });

  it('logs out through cookie revocation and confirms that readback is unauthorized',async()=>{
    vi.stubGlobal('localStorage',storage());
    const fetcher=vi.fn(async(input:RequestInfo|URL,init?:RequestInit)=>{
      const url=String(input);
      if(url.includes('/session')&&init?.method==='POST')return new Response(JSON.stringify({state:'LOGGED_OUT'}));
      if(url.includes('/session')&&init?.method==='GET')return new Response(JSON.stringify({code:'AUTH_UNAUTHORIZED'}),{status:401});
      throw new Error('UNEXPECTED_URL:'+url);
    });
    vi.stubGlobal('fetch',fetcher);

    expect(await logoutV3Admin(false)).toBeNull();
    expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body))).toEqual({forgetDevice:false});
    for(const [,init] of fetcher.mock.calls)expect(JSON.stringify(init?.headers??{})).not.toMatch(/session|token/i);
  });

  it('retries one request only after canonical cookie-session readback succeeds',async()=>{
    vi.stubGlobal('localStorage',storage());
    let protectedCalls=0;
    const fetcher=vi.fn(async(input:RequestInfo|URL,init?:RequestInit)=>{
      const url=String(input);
      if(url.includes('/session'))return new Response(JSON.stringify(session()));
      if(url==='/protected'){
        protectedCalls++;
        return protectedCalls===1?new Response('{}',{status:401}):new Response('{"ok":true}');
      }
      throw new Error('UNEXPECTED_URL:'+url+':'+String(init?.method));
    });
    vi.stubGlobal('fetch',fetcher);
    await refreshV3AdminSession();

    const response=await fetchWithV3AdminSessionReadback('/protected',{method:'GET'});
    expect(response.status).toBe(200);
    expect(protectedCalls).toBe(2);
  });

  it('does not let a delayed pre-logout session readback restore the revoked session',async()=>{
    vi.stubGlobal('localStorage',storage());
    let resolveOldRead!:(response:Response)=>void;
    let reads=0;
    const fetcher=vi.fn(async(input:RequestInfo|URL,init?:RequestInit)=>{
      const url=String(input);
      if(url.includes('/session')&&init?.method==='POST')return new Response(JSON.stringify({state:'LOGGED_OUT'}));
      if(url.includes('/session')&&init?.method==='GET'){
        reads++;
        if(reads===1)return new Response(JSON.stringify(session()));
        if(reads===2)return new Promise<Response>(resolve=>{resolveOldRead=resolve;});
        return new Response(JSON.stringify({code:'AUTH_UNAUTHORIZED'}),{status:401});
      }
      throw new Error('UNEXPECTED_URL:'+url+':'+String(init?.method));
    });
    vi.stubGlobal('fetch',fetcher);
    await refreshV3AdminSession();
    const seen:Array<ReturnType<typeof session>|null>=[];
    const unsubscribe=subscribeV3AdminSession(value=>seen.push(value));
    try{
      const oldRead=refreshV3AdminSession();
      await vi.waitFor(()=>expect(reads).toBe(2));
      await logoutV3Admin(false);
      resolveOldRead(new Response(JSON.stringify(session())));
      await oldRead;
      let current:ReturnType<typeof session>|null|undefined;
      const readCurrent=subscribeV3AdminSession(value=>{current=value;});
      readCurrent();
      expect(current).toBeNull();
      expect(seen.at(-1)).toBeNull();
    }finally{unsubscribe();}
  });

  it('keeps browser-readable Admin credentials out of the production V3 client',()=>{
    for(const file of ['App.tsx','auth.ts','canonical.ts','business-config-extract.ts','formal-draft.tsx','formal-read-model.tsx']){
      const source=readFileSync(new URL('./'+file,import.meta.url),'utf8');
      expect(source).not.toContain('sessionToken');
      expect(source).not.toContain('x-mfk-admin-session');
      expect(source).not.toMatch(/localStorage\.(setItem|getItem).*session/i);
      expect(source).not.toMatch(/sessionStorage|indexedDB/i);
    }
  });
});
