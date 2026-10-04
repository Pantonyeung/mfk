import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {createMfkAdminConfigEnvelope} from '../../contracts/admin-config-sync-v1.ts';
import {
  continueAdminBrowser,
  hydrateAdminFromCanonical,
  loginAdminBrowser,
  logoutAdminBrowser,
  readRememberedAdminDevice,
  readStoredAdminBrowserSession,
  refreshAdminBrowserSession,
} from './admin-browser-session.ts';

function installStorage(){
  const create=()=>{
    const values=new Map<string,string>();
    return{values,storage:{
      getItem:(key:string)=>values.get(key)??null,
      setItem:(key:string,value:string)=>{values.set(key,String(value));},
      removeItem:(key:string)=>{values.delete(key);},
      clear:()=>values.clear(),
      key:(index:number)=>[...values.keys()][index]??null,
      get length(){return values.size;},
    }};
  };
  const local=create(),session=create();
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:local.storage});
  Object.defineProperty(globalThis,'sessionStorage',{configurable:true,value:session.storage});
  Object.defineProperty(globalThis,'window',{configurable:true,value:{localStorage:local.storage,sessionStorage:session.storage}});
  return{local:local.values,session:session.values};
}

const SESSION_VIEW={
  schema:'MFK_IDENTITY_SESSION_V1',state:'AUTHENTICATED',actorId:'owner-1',displayName:'Owner',role:'ADMIN',
  deviceId:'admin-device-1',storeId:'MF01',scope:'STORE',issuedAt:'2026-10-04T01:00:00.000Z',expiresAt:'2026-10-05T01:00:00.000Z',
} as const;

function response(value:unknown,status=200){
  return new Response(JSON.stringify(value),{status,headers:{'content-type':'application/json'}});
}

describe('Admin canonical browser hydration',()=>{
  beforeEach(()=>installStorage());
  afterEach(()=>vi.unstubAllGlobals());

  it('hydrates cloud active revision into local editable cache without inventing raw PIN',()=>{
    const verifier={algorithm:'PBKDF2-SHA256' as const,iterations:120000,saltHex:'11'.repeat(16),hashHex:'22'.repeat(32)};
    const envelope=createMfkAdminConfigEnvelope({
      storeId:'MF01',
      revision:7,
      publishedAt:'2026-09-27T02:00:00.000Z',
      adminFingerprint:'fnv1a32:admin-r7',
      snapshot:{
        catalog:{categories:[],products:[],modifierGroups:[],combos:[],comboPools:[]},
        optionCenter:{sets:[],productLinks:[]},
        staffAuth:{
          schema:'MFK_STAFF_AUTH_V1',
          staff:[{
            staffId:'staff-internal-1',
            loginId:'1111',
            name:'老闆',
            role:'OWNER',
            scope:'STORE',
            adminLogin:true,
            active:true,
            permissions:['PUBLISH_CONFIG'],
            pinVerifier:verifier,
          }],
        },
        availability:{},
        storeSettings:{storeName:'磨飯'},
      },
    });

    localStorage.setItem('mfk.admin.sync-outbox.v1',JSON.stringify([{revision:1},{revision:8}]));
    expect(hydrateAdminFromCanonical(envelope)).toBe(7);

    const staff=JSON.parse(localStorage.getItem('mfk.admin.staff.v1')||'[]');
    expect(staff).toHaveLength(1);
    expect(staff[0].id).toBe('staff-internal-1');
    expect(staff[0].loginId).toBe('1111');
    expect(staff[0].name).toBe('老闆');
    expect(staff[0].pin).toBe('');
    expect(staff[0].pinVerifier).toEqual(verifier);
    expect(JSON.stringify(staff)).not.toContain('"pin":"1234"');

    const active=JSON.parse(localStorage.getItem('mfk.admin.active-release.v1')||'null');
    expect(active.version).toBe(7);
    const releases=JSON.parse(localStorage.getItem('mfk.admin.releases.v1')||'[]');
    expect(releases[0].version).toBe(7);
    expect(JSON.parse(localStorage.getItem('mfk.admin.catalog-draft.v2')||'null')).toEqual(envelope.snapshot.catalog);
    expect(JSON.parse(localStorage.getItem('mfk.admin.sync-outbox.v1')||'[]')).toEqual([{revision:8}]);
  });
});

describe('Admin canonical cookie session client',()=>{
  beforeEach(()=>installStorage());
  afterEach(()=>vi.unstubAllGlobals());

  it('logs in with cookie credentials, performs canonical readback, and stores no credential',async()=>{
    const storage=installStorage();
    const calls:Array<{url:string;init:RequestInit}>=[];
    vi.stubGlobal('fetch',vi.fn(async(input:RequestInfo|URL,init:RequestInit={})=>{
      const url=String(input);calls.push({url,init});
      if(url.includes('/auth/challenge'))return response({challengeId:'challenge-1',nonce:'ab'.repeat(32),saltHex:'11'.repeat(16),iterations:100000,expiresAt:'2026-10-04T01:02:00.000Z'},201);
      if(url.includes('/auth/verify'))return response(SESSION_VIEW,201);
      if(url.includes('/auth/session'))return response(SESSION_VIEW);
      return response({code:'NOT_FOUND'},404);
    }));

    const session=await loginAdminBrowser('owner','2468',true);
    expect(session).toEqual(SESSION_VIEW);
    expect(calls.map(call=>call.url)).toEqual([
      '/api/identity/admin/auth/challenge?storeId=MF01',
      '/api/identity/admin/auth/verify?storeId=MF01',
      '/api/identity/admin/auth/session?storeId=MF01',
    ]);
    for(const call of calls)expect(call.init.credentials).toBe('include');
    expect(new Headers(calls[0]!.init.headers).get('x-mfk-csrf')).toBe('MFK_IDENTITY_V1');
    const verifyBody=JSON.parse(String(calls[1]!.init.body));
    expect(verifyBody).toMatchObject({loginId:'owner',rememberDevice:true});
    expect(verifyBody.deviceId).toMatch(/^admin-/);
    expect(JSON.stringify([...storage.local.entries()])).not.toContain('sessionToken');
    expect(JSON.stringify([...storage.session.entries()])).not.toContain('sessionToken');
    expect(readStoredAdminBrowserSession()).toEqual(SESSION_VIEW);
  });

  it('rebuilds state from cookie readback and purges the legacy browser token on reload',async()=>{
    const storage=installStorage();
    const leaked=JSON.stringify({sessionToken:'s'.repeat(64),staffId:'owner-1'});
    storage.local.set('mfk.admin.browser-session.v1',leaked);
    storage.session.set('mfk.admin.browser-session.v1',leaked);
    vi.stubGlobal('fetch',vi.fn(async()=>response(SESSION_VIEW)));

    expect(await refreshAdminBrowserSession()).toEqual(SESSION_VIEW);
    expect(storage.local.has('mfk.admin.browser-session.v1')).toBe(false);
    expect(storage.session.has('mfk.admin.browser-session.v1')).toBe(false);
  });

  it('fails closed when canonical session readback has an unknown network outcome',async()=>{
    vi.stubGlobal('fetch',vi.fn(async()=>response(SESSION_VIEW)));
    expect(await refreshAdminBrowserSession()).toEqual(SESSION_VIEW);

    vi.stubGlobal('fetch',vi.fn(async()=>{throw new TypeError('network unavailable');}));
    await expect(refreshAdminBrowserSession()).rejects.toThrow('network unavailable');
    expect(readStoredAdminBrowserSession()).toBeNull();
  });

  it('requires an explicit remembered Continue, then confirms logout by readback',async()=>{
    localStorage.setItem('mfk.admin.identity-device.v1','admin-device-1');
    let sessionReads=0;
    vi.stubGlobal('fetch',vi.fn(async(input:RequestInfo|URL,init:RequestInit={})=>{
      const url=String(input),method=String(init.method||'GET');
      if(url.includes('/remembered-device')&&method==='GET')return response({state:'CONTINUE_AVAILABLE',actorId:'owner-1',displayName:'Owner',deviceId:'admin-device-1',storeId:'MF01',expiresAt:'2027-01-02T01:00:00.000Z'});
      if(url.includes('/remembered-device')&&method==='POST')return response(SESSION_VIEW,201);
      if(url.includes('/auth/session')&&method==='POST')return response({state:'LOGGED_OUT'});
      if(url.includes('/auth/session')&&method==='GET')return ++sessionReads===1?response(SESSION_VIEW):response({code:'AUTH_UNAUTHORIZED'},401);
      return response({code:'NOT_FOUND'},404);
    }));

    expect(await readRememberedAdminDevice()).toMatchObject({state:'CONTINUE_AVAILABLE',displayName:'Owner'});
    expect(await continueAdminBrowser()).toEqual(SESSION_VIEW);
    expect(await logoutAdminBrowser(false)).toBeNull();
    expect(readStoredAdminBrowserSession()).toBeNull();
    const logoutCall=(vi.mocked(fetch).mock.calls as Array<[RequestInfo|URL,RequestInit]>).find(([,init])=>String(init.method)==='POST'&&String(init.body).includes('forgetDevice'));
    expect(JSON.parse(String(logoutCall?.[1].body))).toEqual({forgetDevice:false});
  });
});


describe('Admin canonical readback gate',()=>{
  it('never trusts local healthy state without an authenticated cloud comparison path',()=>{
    const bootstrap=readFileSync(new URL('./AdminCanonicalBootstrap.tsx',import.meta.url),'utf8');
    const sync=readFileSync(new URL('./admin-sync-client.ts',import.meta.url),'utf8');
    const queryClient=readFileSync(new URL('./admin-query-client.ts',import.meta.url),'utf8');
    const worker=readFileSync(new URL('../worker.ts',import.meta.url),'utf8');

    expect(bootstrap).toContain('adminCanonicalPublisherQueryOptions');
    expect(bootstrap).toContain('adminQueryClient.fetchQuery');
    expect(queryClient).toContain('readCanonicalAdminActiveWithPublisherKey');
    expect(bootstrap).not.toContain("if(local&&sync.state!=='ERROR'){\n        activate();");
    expect(sync).toContain('/api/admin-browser/publisher-active');
    expect(sync).toContain("'x-mfk-admin-publish-key':key");
    expect(worker).toContain("/admin-browser/publisher-active");
    expect(worker).toContain('authorizeAdminRead(request)');
  });
});
