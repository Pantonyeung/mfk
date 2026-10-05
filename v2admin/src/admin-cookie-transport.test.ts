import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {createMfkAdminConfigEnvelope} from '../../contracts/admin-config-sync-v1.ts';
import {
  fetchWithCanonicalAdminSessionReadback,
  readStoredAdminBrowserSession,
  refreshAdminBrowserSession,
} from './admin-browser-session.ts';
import {writeAdminStored} from './admin-local-store.ts';
import {flushAdminSyncOutbox} from './admin-sync-client.ts';

const SESSION_VIEW={
  schema:'MFK_IDENTITY_SESSION_V1',state:'AUTHENTICATED',actorId:'owner-1',displayName:'Owner',role:'ADMIN',
  deviceId:'admin-device-1',storeId:'MF01',scope:'STORE',issuedAt:'2026-10-04T01:00:00.000Z',expiresAt:'2026-10-05T01:00:00.000Z',
} as const;

function response(value:unknown,status=200){
  return new Response(JSON.stringify(value),{status,headers:{'content-type':'application/json'}});
}

function storage(){
  const values=new Map<string,string>();
  return{
    getItem:(key:string)=>values.get(key)??null,
    setItem:(key:string,value:string)=>{values.set(key,String(value));},
    removeItem:(key:string)=>{values.delete(key);},
    clear:()=>values.clear(),
    key:(index:number)=>[...values.keys()][index]??null,
    get length(){return values.size;},
  };
}

async function establishSession(){
  vi.stubGlobal('fetch',vi.fn(async()=>response(SESSION_VIEW)));
  expect(await refreshAdminBrowserSession()).toEqual(SESSION_VIEW);
}

describe('canonical Admin cookie transport',()=>{
  beforeEach(()=>{
    const localStorage=storage(),sessionStorage=storage();
    Object.defineProperty(globalThis,'window',{configurable:true,value:{localStorage,sessionStorage,dispatchEvent:vi.fn()}});
    Object.defineProperty(globalThis,'localStorage',{configurable:true,value:localStorage});
    Object.defineProperty(globalThis,'sessionStorage',{configurable:true,value:sessionStorage});
  });
  afterEach(()=>vi.unstubAllGlobals());

  it('performs one canonical readback and one credentialed retry after a protected request returns 401',async()=>{
    await establishSession();
    const calls:Array<{path:string;init:RequestInit}>=[];
    let protectedReads=0;
    vi.stubGlobal('fetch',vi.fn(async(input:RequestInfo|URL,init:RequestInit={})=>{
      const path=String(input);calls.push({path,init});
      if(path.includes('/api/identity/admin/auth/session'))return response(SESSION_VIEW);
      protectedReads++;
      return protectedReads===1?response({code:'AUTH_UNAUTHORIZED'},401):response({ok:true});
    }));

    const result=await fetchWithCanonicalAdminSessionReadback('/api/admin-browser/active',{method:'GET'});

    expect(result.status).toBe(200);
    expect(calls.map(call=>call.path)).toEqual([
      '/api/admin-browser/active',
      '/api/identity/admin/auth/session?storeId=MF01',
      '/api/admin-browser/active',
    ]);
    for(const call of calls)expect(call.init.credentials).toBe('include');
    expect(JSON.stringify(calls)).not.toContain('x-mfk-admin-session');
  });

  it('does not retry when the canonical readback says the session is unauthorized',async()=>{
    await establishSession();
    let protectedReads=0,sessionReads=0;
    vi.stubGlobal('fetch',vi.fn(async(input:RequestInfo|URL)=>{
      const path=String(input);
      if(path.includes('/api/identity/admin/auth/session')){
        sessionReads++;
        return response({code:'AUTH_UNAUTHORIZED'},401);
      }
      protectedReads++;
      return response({code:'AUTH_UNAUTHORIZED'},401);
    }));

    const result=await fetchWithCanonicalAdminSessionReadback('/api/admin-browser/publish',{method:'POST'});

    expect(result.status).toBe(401);
    expect(protectedReads).toBe(1);
    expect(sessionReads).toBe(1);
    expect(readStoredAdminBrowserSession()).toBeNull();
  });

  it('stops after one retry even when the protected endpoint remains unauthorized',async()=>{
    await establishSession();
    let protectedReads=0,sessionReads=0;
    vi.stubGlobal('fetch',vi.fn(async(input:RequestInfo|URL)=>{
      const path=String(input);
      if(path.includes('/api/identity/admin/auth/session')){
        sessionReads++;
        return response(SESSION_VIEW);
      }
      protectedReads++;
      return response({code:'AUTH_UNAUTHORIZED'},401);
    }));

    const result=await fetchWithCanonicalAdminSessionReadback('/api/admin-browser/active',{method:'GET'});

    expect(result.status).toBe(401);
    expect(protectedReads).toBe(2);
    expect(sessionReads).toBe(1);
  });

  it('coalesces concurrent 401 readbacks instead of multiplying session requests',async()=>{
    await establishSession();
    let protectedReads=0,sessionReads=0,releaseReadback:(response:Response)=>void=()=>{};
    const delayedReadback=new Promise<Response>(resolve=>{releaseReadback=resolve;});
    vi.stubGlobal('fetch',vi.fn(async(input:RequestInfo|URL)=>{
      const path=String(input);
      if(path.includes('/api/identity/admin/auth/session')){
        sessionReads++;
        return delayedReadback;
      }
      protectedReads++;
      return protectedReads<=2?response({code:'AUTH_UNAUTHORIZED'},401):response({ok:true});
    }));

    const first=fetchWithCanonicalAdminSessionReadback('/api/admin-browser/active',{method:'GET'});
    const second=fetchWithCanonicalAdminSessionReadback('/api/admin-browser/publish',{method:'POST'});
    await Promise.resolve();
    await Promise.resolve();
    expect(sessionReads).toBe(1);
    releaseReadback(response(SESSION_VIEW));

    const results=await Promise.all([first,second]);
    expect(results.map(row=>row.status)).toEqual([200,200]);
    expect(protectedReads).toBe(4);
    expect(sessionReads).toBe(1);
  });

  it('leaves a rejected publish queued without starting an unbounded background flush',async()=>{
    await establishSession();
    const envelope=createMfkAdminConfigEnvelope({
      storeId:'MF01',revision:8,publishedAt:'2026-10-05T02:00:00.000Z',adminFingerprint:'admin-8',snapshot:{catalog:{},staffAuth:{staff:[]}},
    });
    writeAdminStored('sync-outbox.v1',[envelope]);
    let publishRequests=0,sessionReads=0;
    vi.stubGlobal('fetch',vi.fn(async(input:RequestInfo|URL)=>{
      const path=String(input);
      if(path.includes('/api/identity/admin/auth/session')){
        sessionReads++;
        return response({code:'AUTH_UNAUTHORIZED'},401);
      }
      publishRequests++;
      return response({code:'AUTH_UNAUTHORIZED'},401);
    }));

    const status=await flushAdminSyncOutbox();

    expect(status).toMatchObject({state:'ERROR',error:'AUTH_UNAUTHORIZED'});
    expect(publishRequests).toBe(1);
    expect(sessionReads).toBe(1);
  });
});
