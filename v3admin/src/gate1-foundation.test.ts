import {afterEach,describe,expect,it,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {QueryClient} from '@tanstack/react-query';
import {createMfkAdminConfigEnvelope} from '../../contracts/admin-config-sync-v1.ts';
import {browserSafeAdminActiveReadback} from '../../contracts/admin-browser-active-readback-v1.ts';
import {readV3CanonicalAdminActive,v3AdminCanonicalQueryKey} from './canonical.ts';
import {releaseIdentityMatches,releaseVerificationMatches,V3_RELEASE_REFETCH_INTERVAL_MS} from './release.ts';
import {V3_ADMIN_STATE_AUTHORITY,resetV3AdminServerQueries} from './state-authority.ts';

afterEach(()=>vi.unstubAllGlobals());

describe('Admin V3 one-shot Gate 1',()=>{
  it('uses the browser-safe readback contract and retains canonical source identity',async()=>{
    const envelope=createMfkAdminConfigEnvelope({
      storeId:'MF01',
      revision:7,
      publishedAt:'2026-09-30T14:00:00.000Z',
      adminFingerprint:'fnv1a32:admin',
      snapshot:{catalog:{categories:[{id:'C1'}],products:[{id:'P1'}],modifierGroups:[],combos:[]},staffAuth:{staff:[{pinVerifier:{hashHex:'synthetic',saltHex:'synthetic'}}]},providerSecrets:{secret:'synthetic'}},
    });
    const before=structuredClone(envelope),readback=browserSafeAdminActiveReadback(envelope);
    vi.stubGlobal('fetch',vi.fn(async(_input:RequestInfo|URL,init?:RequestInit)=>{
      expect(init?.cache).toBe('no-store');
      return new Response(JSON.stringify(readback),{status:200,headers:{'content-type':'application/json'}});
    }));
    const result=await readV3CanonicalAdminActive({storeId:'MF01',sessionToken:'s'.repeat(64)});
    expect(result.fingerprint).toBe(envelope.fingerprint);
    expect(result.schema).toBe('MFK_ADMIN_BROWSER_ACTIVE_READBACK_V1');expect(result.sourceFingerprint).toBe(envelope.fingerprint);
    expect(result.revision).toBe(envelope.revision);expect(result.sourceRevision).toBe(envelope.revision);expect(result.publishedAt).toBe(envelope.publishedAt);expect(result.adminFingerprint).toBe(envelope.adminFingerprint);
    expect(JSON.stringify(result.snapshot)).not.toMatch(/pinVerifier|hashHex|saltHex|providerSecrets/);expect(envelope).toEqual(before);
    expect(v3AdminCanonicalQueryKey('MF01')).toEqual(['mfk','admin-v3','canonical','active','MF01']);
  });

  it('rejects malformed browser readback store identity',async()=>{
    const envelope=createMfkAdminConfigEnvelope({
      storeId:'MF01',
      revision:8,
      publishedAt:'2026-09-30T14:05:00.000Z',
      adminFingerprint:'fnv1a32:admin',
      snapshot:{catalog:{categories:[],products:[],modifierGroups:[],combos:[]}},
    });
    vi.stubGlobal('fetch',vi.fn(async()=>new Response(JSON.stringify({...browserSafeAdminActiveReadback(envelope),storeId:'X'.repeat(65)}),{status:200,headers:{'content-type':'application/json'}})));
    await expect(readV3CanonicalAdminActive({storeId:'MF01',sessionToken:'s'.repeat(64)})).rejects.toThrow('ADMIN_BROWSER_ACTIVE_STORE_ID_INVALID');
  });

  it('rejects a valid browser readback for another store',async()=>{
    const envelope=createMfkAdminConfigEnvelope({
      storeId:'MF02',
      revision:9,
      publishedAt:'2026-09-30T14:10:00.000Z',
      adminFingerprint:'fnv1a32:admin',
      snapshot:{catalog:{categories:[],products:[],modifierGroups:[],combos:[]}},
    });
    vi.stubGlobal('fetch',vi.fn(async()=>new Response(JSON.stringify(browserSafeAdminActiveReadback(envelope)),{status:200,headers:{'content-type':'application/json'}})));
    await expect(readV3CanonicalAdminActive({storeId:'MF01',sessionToken:'s'.repeat(64)})).rejects.toThrow('V3_ADMIN_CANONICAL_STORE_MISMATCH');
  });

  it('rejects raw canonical envelopes at the browser read boundary',async()=>{
    const envelope=createMfkAdminConfigEnvelope({storeId:'MF01',revision:7,publishedAt:'2026-10-05T00:00:00.000Z',adminFingerprint:'source',snapshot:{catalog:{products:[]}}});
    vi.stubGlobal('fetch',vi.fn(async()=>new Response(JSON.stringify(envelope))));
    await expect(readV3CanonicalAdminActive({storeId:'MF01',sessionToken:'synthetic'})).rejects.toThrow('ADMIN_BROWSER_ACTIVE_SCHEMA_UNSUPPORTED');
  });

  it.each([
    [{fingerprint:'other'},'ADMIN_BROWSER_ACTIVE_FINGERPRINT_ALIAS_MISMATCH'],
    [{sourceRevision:8},'ADMIN_BROWSER_ACTIVE_REVISION_ALIAS_MISMATCH'],
    [{snapshot:{}},'ADMIN_BROWSER_ACTIVE_CATALOG_REQUIRED'],
    [{snapshot:{catalog:{products:[]},pinVerifier:{hashHex:'private',saltHex:'private'}}},'ADMIN_BROWSER_ACTIVE_PRIVATE_FIELD_REJECTED:snapshot.pinVerifier'],
  ])('fails closed on malformed or private browser readback (%s)',async(patch,code)=>{
    const readback=browserSafeAdminActiveReadback(createMfkAdminConfigEnvelope({storeId:'MF01',revision:7,publishedAt:'2026-10-05T00:00:00.000Z',adminFingerprint:'source',snapshot:{catalog:{products:[]}}}));
    vi.stubGlobal('fetch',vi.fn(async()=>new Response(JSON.stringify({...readback,...patch}))));
    await expect(readV3CanonicalAdminActive({storeId:'MF01',sessionToken:'synthetic'})).rejects.toThrow(code);
  });

  it('separates loaded client release from serving release identity',()=>{
    const same={releaseId:'r1',sourceSha:'a'.repeat(40),buildTime:'2026-09-30T14:00:00.000Z'};
    expect(releaseIdentityMatches(same,same)).toBe(true);
    expect(releaseIdentityMatches(same,{...same,releaseId:'r2'})).toBe(false);
    expect(releaseIdentityMatches(same,{...same,buildTime:'2026-09-30T14:01:00.000Z'})).toBe(false);
  });

  it('fails closed while serving release verification is not current',()=>{
    const same={releaseId:'r1',sourceSha:'a'.repeat(40),buildTime:'2026-09-30T14:00:00.000Z'};
    expect(releaseVerificationMatches(same,same,true)).toBe(true);
    expect(releaseVerificationMatches(same,same,false)).toBeNull();
    expect(releaseVerificationMatches(same,undefined,true)).toBeNull();
    expect(V3_RELEASE_REFETCH_INTERVAL_MS).toBeGreaterThan(0);
  });

  it('revalidates business state through lifecycle and doorbells without fixed polling',()=>{
    const source=(file:string)=>readFileSync(new URL('./'+file,import.meta.url),'utf8');
    for(const file of ['App.tsx','formal-read-model.tsx']){
      const text=source(file);
      expect(text).not.toContain('V3_DATA_REFETCH_INTERVAL_MS');
      expect(text).toContain('refetchInterval:false');
      expect(text).toContain("refetchOnMount:'always'");
      expect(text).toContain('refetchOnReconnect:true');
    }
    expect(source('formal-read-model.tsx')).not.toContain('new WebSocket');
    expect(source('formal-read-model.tsx')).not.toContain('window.setTimeout(connect');
    expect(source('App.tsx')).toContain('await resetV3AdminServerQueries(queryClient)');
  });

  it('can clear only the in-memory V3 query cache and force active queries back to server truth',async()=>{
    const client=new QueryClient();
    const key=['mfk','admin-v3','canonical','active','MF01'] as const;
    client.setQueryData(key,{revision:1,source:'stale'});
    expect(client.getQueryData(key)).toEqual({revision:1,source:'stale'});
    await resetV3AdminServerQueries(client);
    expect(client.getQueryData(key)).toBeUndefined();
  });

  it('does not enable a durable outbox by default',()=>{
    expect(V3_ADMIN_STATE_AUTHORITY.outbox).toContain('CONDITIONAL_DEXIE_ONLY');
    expect(V3_ADMIN_STATE_AUTHORITY.v2LocalStorageRead).toBe(false);
    expect(V3_ADMIN_STATE_AUTHORITY.derivedServerStatusPersisted).toBe(false);
  });
});
