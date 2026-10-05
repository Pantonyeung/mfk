import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import worker from '../../web-acceptance-worker.ts';
import {createMfkAdminConfigEnvelope,validateMfkAdminConfigEnvelope} from '../../../contracts/admin-config-sync-v1.ts';

const SESSION={
  schema:'MFK_IDENTITY_SESSION_V1',state:'AUTHENTICATED',actorId:'staff-1',displayName:'店員一',role:'MFP_OPERATOR',
  deviceId:'mfp-mobile-device-1',storeId:'MF01',scope:'STORE',issuedAt:'2026-10-05T00:00:00.000Z',expiresAt:'2026-10-06T00:00:00.000Z',
} as const;

function response(value:unknown,status=200,headers:HeadersInit={}){
  return new Response(JSON.stringify(value),{status,headers:{'content-type':'application/json',...headers}});
}

function storage(){
  const values=new Map<string,string>();
  return{
    values,
    getItem:(key:string)=>values.get(key)??null,
    setItem:(key:string,value:string)=>{values.set(key,String(value));},
    removeItem:(key:string)=>{values.delete(key);},
    clear:()=>values.clear(),
    key:(index:number)=>[...values.keys()][index]??null,
    get length(){return values.size;},
  };
}

describe('MFP Mobile browser session client',()=>{
  beforeEach(()=>{
    vi.resetModules();
    const localStorage=storage(),sessionStorage=storage();
    Object.defineProperty(globalThis,'window',{configurable:true,value:{localStorage,sessionStorage,location:{hostname:'mfk-smt-web.yeungyi88.workers.dev'}}});
    Object.defineProperty(globalThis,'localStorage',{configurable:true,value:localStorage});
    Object.defineProperty(globalThis,'sessionStorage',{configurable:true,value:sessionStorage});
  });
  afterEach(()=>vi.unstubAllGlobals());

  it('login derives a transient proof, confirms canonical readback, and stores only a non-secret device id',async()=>{
    const calls:Array<{path:string;init:RequestInit;body:Record<string,unknown>}>=[];
    vi.stubGlobal('fetch',vi.fn(async(input:RequestInfo|URL,init:RequestInit={})=>{
      const path=String(input),body=init.body?JSON.parse(String(init.body)):{};
      calls.push({path,init,body});
      if(path.endsWith('/auth/challenge'))return response({challengeId:'challenge-1',loginId:'staff-one',nonce:'ab'.repeat(32),saltHex:'cd'.repeat(16),iterations:100000,expiresAt:'2026-10-05T00:02:00.000Z'},201);
      if(path.endsWith('/auth/verify'))return response(SESSION,201,{'set-cookie':'__Host-mfk_session=opaque; Path=/; HttpOnly; Secure'});
      if(path.endsWith('/auth/session'))return response(SESSION);
      return response({code:'NOT_FOUND'},404);
    }));
    const client=await import('./mfp-mobile-session.ts');

    expect(await client.loginMfpMobile('staff-one','2468',true)).toEqual(SESSION);
    expect(calls.map(call=>call.path)).toEqual([
      '/__mfk/mfp-auth/auth/challenge',
      '/__mfk/mfp-auth/auth/verify',
      '/__mfk/mfp-auth/auth/session',
    ]);
    expect(calls[1]!.body).toMatchObject({loginId:'staff-one',rememberDevice:true});
    expect(calls[1]!.body.proofHex).toMatch(/^[0-9a-f]{64}$/);
    expect(calls[1]!.body).not.toHaveProperty('pin');
    expect(JSON.stringify((localStorage as any).values)).not.toContain('2468');
    expect(JSON.stringify((sessionStorage as any).values)).not.toContain('2468');
    expect([...(localStorage as any).values.keys()]).toEqual(['mfk:mfp-mobile:device:v1']);
    for(const call of calls)expect(call.init.credentials).toBe('include');
  });

  it('supports Continue, readback, logout, and clears in-memory authority on an unknown Session',async()=>{
    let sessionReads=0;
    vi.stubGlobal('fetch',vi.fn(async(input:RequestInfo|URL,init:RequestInit={})=>{
      const path=String(input);
      if(path.endsWith('/auth/remembered-device')&&(!init.method||init.method==='GET'))return response({state:'CONTINUE_AVAILABLE',actorId:'staff-1',displayName:'店員一',deviceId:'mfp-mobile-device-1',storeId:'MF01',expiresAt:'2027-01-01T00:00:00.000Z'});
      if(path.endsWith('/auth/remembered-device')&&init.method==='POST')return response(SESSION,201);
      if(path.endsWith('/auth/session')&&init.method==='POST')return response({state:'LOGGED_OUT'});
      if(path.endsWith('/auth/session'))return ++sessionReads===1?response(SESSION):response({code:'MFP_SESSION_UNAUTHORIZED'},401);
      return response({code:'NOT_FOUND'},404);
    }));
    const client=await import('./mfp-mobile-session.ts');
    localStorage.setItem('mfk:mfp-mobile:device:v1','mfp-mobile-device-1');

    const remembered=await client.readRememberedMfpMobileDevice();
    expect(remembered?.deviceId).toBe('mfp-mobile-device-1');
    expect(await client.continueMfpMobile(remembered!)).toEqual(SESSION);
    expect(client.readActiveMfpMobileSession()).toEqual(SESSION);
    await client.logoutMfpMobile();
    expect(client.readActiveMfpMobileSession()).toBeNull();
  });
});

describe('MFP Mobile public Worker gateway',()=>{
  function env(adminStatus:number,adminBody:unknown={code:'MFP_SESSION_UNAUTHORIZED'}){
    const calls:Request[]=[];
    return{
      calls,
      bindings:{
        WEB_ACCEPTANCE_TOKEN:'preview-secret',MFK_SOURCE_SHA:'sha',MFK_BUILD_ID:'build',MFK_VERSION:{id:'v',timestamp:'now'},
        ASSETS:{fetch:async()=>new Response('asset')},
        ADMIN_API:{fetch:async(request:Request)=>{calls.push(request);return response(adminBody,adminStatus);}},
      },
    };
  }

  function commandRequest(origin='https://mfk-smt-web.yeungyi88.workers.dev'){
    return new Request(origin+'/__mfk/mfp-command',{method:'POST',headers:{
      origin,'sec-fetch-site':'same-origin','x-mfk-csrf':'MFK_IDENTITY_V1','content-type':'application/json',
      cookie:'mfk_smt_web_acceptance=preview-secret; __Host-mfk_session=staff-session-secret',
    },body:'{}'});
  }

  it.each([[401,'unknown'],[403,'revoked']])('fails Admin authority status %s closed before any Store Kernel binding',async(status)=>{
    const mock=env(status);
    const result=await worker.fetch(commandRequest(),mock.bindings as any);
    expect(result.status).toBe(status);
    expect(mock.calls).toHaveLength(1);
    const forwarded=mock.calls[0]!;
    expect(forwarded.url).toContain('/api/identity/mfp/authorize-command?storeId=MF01');
    expect(forwarded.headers.get('cookie')).toBe('__Host-mfk_session=staff-session-secret');
    expect(forwarded.headers.get('cookie')).not.toContain('preview-secret');
    expect(forwarded.headers.get('x-mfk-web-acceptance')).toBeNull();
  });

  it('returns the explicit off-LAN blocker after valid auth instead of inventing a Cloud Order authority',async()=>{
    const mock=env(200,{ok:true,actorId:'staff-1',displayName:'店員一',role:'MFP_OPERATOR',deviceId:'mfp-mobile-device-1',storeId:'MF01',staffSessionRef:'identity:session:'+('a'.repeat(64))});
    const result=await worker.fetch(commandRequest(),mock.bindings as any);
    expect(result.status).toBe(501);
    expect(await result.json()).toEqual({code:'REMOTE_OFF_LAN_COMMAND_PATH_NOT_IMPLEMENTED'});
    expect(mock.calls).toHaveLength(1);
  });

  it('rejects cross-site identity mutations before calling the canonical authority',async()=>{
    const mock=env(201,SESSION);
    const request=new Request('https://mfk-smt-web.yeungyi88.workers.dev/__mfk/mfp-auth/auth/challenge',{
      method:'POST',headers:{origin:'https://evil.example','sec-fetch-site':'cross-site','content-type':'application/json',cookie:'mfk_smt_web_acceptance=preview-secret'},
      body:JSON.stringify({loginId:'staff-one'}),
    });
    const result=await worker.fetch(request,mock.bindings as any);
    expect(result.status).toBe(403);
    expect(mock.calls).toHaveLength(0);
  });

  it('removes the complete staffAuth credential projection before public browser delivery',async()=>{
    const canonical=createMfkAdminConfigEnvelope({
      storeId:'MF01',revision:9,publishedAt:'2026-10-05T05:00:00.000Z',adminFingerprint:'admin-9',
      snapshot:{
        catalog:{categories:[],products:[]},
        staffAuth:{staff:[{staffId:'staff-1',loginId:'staff-one',pinVerifier:{hashHex:'secret-hash'}}]},
      },
    });
    vi.stubGlobal('fetch',vi.fn(async()=>response(canonical)));
    const mock=env(500);
    const result=await worker.fetch(new Request('https://mfk-smt-web.yeungyi88.workers.dev/__mfk/admin/api/admin-sync/active?storeId=MF01',{
      headers:{cookie:'mfk_smt_web_acceptance=preview-secret'},
    }),mock.bindings as any);
    expect(result.status).toBe(200);
    const projected=validateMfkAdminConfigEnvelope(await result.json());
    expect(projected.snapshot).not.toHaveProperty('staffAuth');
    expect(JSON.stringify(projected)).not.toContain('secret-hash');
    expect(projected.fingerprint).not.toBe(canonical.fingerprint);
    expect(result.headers.get('x-mfk-config-projection')).toBe('PUBLIC_MFP_REDACTED');
  });

  it('source guard keeps preview access separate from staff Session and adds no identity database',()=>{
    const source=readFileSync(new URL('../../web-acceptance-worker.ts',import.meta.url),'utf8');
    const config=readFileSync(new URL('../../wrangler.web-acceptance.jsonc',import.meta.url),'utf8');
    const identityProxy=source.slice(source.indexOf('async function proxyMfpIdentity'),source.indexOf('async function proxyMfpFormalCommand'));
    const commandProxy=source.slice(source.indexOf('async function proxyMfpFormalCommand'),source.indexOf('async function smmAcceptanceProbe'));
    expect(identityProxy).not.toContain('WEB_ACCEPTANCE_TOKEN');
    expect(identityProxy).not.toContain('x-mfk-web-acceptance');
    expect(commandProxy).not.toContain('WEB_ACCEPTANCE_TOKEN');
    expect(commandProxy).not.toContain('x-mfk-web-acceptance');
    expect(config).toContain('"binding": "ADMIN_API"');
    expect(config).toContain('"service": "mfk-admin"');
    expect(config).not.toContain('"d1_databases"');
    expect(config).not.toContain('"durable_objects"');
    expect(config).not.toContain('"kv_namespaces"');
  });
});
