import {afterEach,describe,expect,it,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {QueryClient} from '@tanstack/react-query';
import {createMfkAdminConfigEnvelope} from '../../contracts/admin-config-sync-v1.ts';
import {canonicalPresentationAllowed,readV3CanonicalAdminActive,v3AdminCanonicalQueryKey} from './canonical.ts';
import {releaseIdentityMatches,releaseVerificationMatches,runtimeIdentityMatches,runtimeWorkspacePresentationAllowed} from './release.ts';
import {V3_ADMIN_STATE_AUTHORITY,resetV3AdminServerQueries} from './state-authority.ts';

afterEach(()=>vi.unstubAllGlobals());

describe('Admin V3 one-shot Gate 1',()=>{
  it('uses the shared canonical contract validator',async()=>{
    const envelope=createMfkAdminConfigEnvelope({
      storeId:'MF01',
      revision:7,
      publishedAt:'2026-09-30T14:00:00.000Z',
      adminFingerprint:'fnv1a32:admin',
      snapshot:{catalog:{categories:[{id:'C1'}],products:[{id:'P1'}],modifierGroups:[],combos:[]}},
    });
    vi.stubGlobal('fetch',vi.fn(async(_input:RequestInfo|URL,init?:RequestInit)=>{
      expect(init?.cache).toBe('no-store');
      return new Response(JSON.stringify(envelope),{status:200,headers:{'content-type':'application/json'}});
    }));
    const result=await readV3CanonicalAdminActive({storeId:'MF01'});
    expect(result.fingerprint).toBe(envelope.fingerprint);
    expect(v3AdminCanonicalQueryKey('MF01')).toEqual(['mfk','admin-v3','canonical','active','MF01']);
  });

  it('rejects envelopes rejected by the controlling shared validator',async()=>{
    const envelope=createMfkAdminConfigEnvelope({
      storeId:'MF01',
      revision:8,
      publishedAt:'2026-09-30T14:05:00.000Z',
      adminFingerprint:'fnv1a32:admin',
      snapshot:{catalog:{categories:[],products:[],modifierGroups:[],combos:[]}},
    });
    vi.stubGlobal('fetch',vi.fn(async()=>new Response(JSON.stringify({...envelope,storeId:'X'.repeat(65)}),{status:200,headers:{'content-type':'application/json'}})));
    await expect(readV3CanonicalAdminActive({storeId:'MF01'})).rejects.toThrow('ADMIN_CONFIG_STORE_ID_INVALID');
  });

  it('rejects a valid canonical envelope for another store',async()=>{
    const envelope=createMfkAdminConfigEnvelope({
      storeId:'MF02',
      revision:9,
      publishedAt:'2026-09-30T14:10:00.000Z',
      adminFingerprint:'fnv1a32:admin',
      snapshot:{catalog:{categories:[],products:[],modifierGroups:[],combos:[]}},
    });
    vi.stubGlobal('fetch',vi.fn(async()=>new Response(JSON.stringify(envelope),{status:200,headers:{'content-type':'application/json'}})));
    await expect(readV3CanonicalAdminActive({storeId:'MF01'})).rejects.toThrow('V3_ADMIN_CANONICAL_STORE_MISMATCH');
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
  });

  it('requires the client, serving manifest and Worker source to match before presentation',()=>{
    const same={releaseId:'r1',sourceSha:'a'.repeat(40),buildTime:'2026-09-30T14:00:00.000Z'};
    expect(runtimeIdentityMatches(same,same,true,same.sourceSha,true)).toBe(true);
    expect(runtimeIdentityMatches(same,same,true,'b'.repeat(40),true)).toBe(false);
    expect(runtimeIdentityMatches(same,{...same,releaseId:'r2'},true,same.sourceSha,true)).toBe(false);
    expect(runtimeIdentityMatches(same,same,false,same.sourceSha,true)).toBeNull();
    expect(runtimeIdentityMatches(same,same,true,same.sourceSha,false)).toBeNull();
  });

  it('keeps an authenticated admitted workspace mounted while a background identity check is pending or reports an update',()=>{
    expect(runtimeWorkspacePresentationAllowed({liveMatch:null,previouslyAdmitted:true,authenticated:true})).toBe(true);
    expect(runtimeWorkspacePresentationAllowed({liveMatch:false,previouslyAdmitted:true,authenticated:true})).toBe(true);
    expect(runtimeWorkspacePresentationAllowed({liveMatch:null,previouslyAdmitted:false,authenticated:true})).toBe(false);
    expect(runtimeWorkspacePresentationAllowed({liveMatch:false,previouslyAdmitted:true,authenticated:false})).toBe(false);
    expect(runtimeWorkspacePresentationAllowed({liveMatch:true,previouslyAdmitted:false,authenticated:false})).toBe(true);
  });

  it('never presents cached canonical data during refresh or after a failed fresh read',()=>{
    expect(canonicalPresentationAllowed({hasData:true,isFetching:false,isError:false,isRefetchError:false})).toBe(true);
    expect(canonicalPresentationAllowed({hasData:true,isFetching:true,isError:false,isRefetchError:false})).toBe(false);
    expect(canonicalPresentationAllowed({hasData:true,isFetching:false,isError:false,isRefetchError:true})).toBe(false);
    expect(canonicalPresentationAllowed({hasData:false,isFetching:false,isError:true,isRefetchError:false})).toBe(false);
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
    expect(source('App.tsx')).toContain('refetchInterval:false');
    expect(source('App.tsx')).toContain("window.addEventListener('pageshow'");
    expect(source('release.ts')).not.toContain('60_000');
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
