import {describe,it,expect} from 'vitest';
import {readV3CanonicalAdminActive} from '../../v3admin/src/canonical.ts';
import worker,{AdminSyncStore} from '../../v3admin/worker.ts';
import {createMfkAdminConfigEnvelope} from '../../contracts/admin-config-sync-v1.ts';
import {createStaffPinVerifier} from '../../contracts/staff-auth-v1.ts';

const identity={storeId:'MF01',deviceId:'PAD-TEST',installationId:'INSTALL-TEST',deviceClass:'PAD'};
const adminOrigin='https://admin.morefunos.com';
const smtOrigin='https://appassets.androidplatform.net';
const adminToken='synthetic-admin-session-'.repeat(3);
const hash=async value=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)))].map(v=>v.toString(16).padStart(2,'0')).join('');

async function harness(){
  const pinVerifier=await createStaffPinVerifier('2468');
  const active=createMfkAdminConfigEnvelope({storeId:'MF01',revision:7,publishedAt:'2026-10-05T00:00:00.000Z',adminFingerprint:'test',snapshot:{
    catalog:{products:[]},posTenders:{schema:'MFK_POS_TENDER_POLICY_V1',revision:1,tenders:[{id:'CASH',label:'Cash',kind:'CASH',enabled:true}]},
    staffAuth:{staff:[{staffId:'OWNER-TEST',loginId:'owner',name:'Test Owner',role:'OWNER',scope:'STORE',active:true,permissions:['ORDER_CREATE'],pinVerifier,adminLogin:true,providerSecret:'must-not-project'}]},
    providerSecrets:{secret:'top-level-must-not-project'},availability:{},capacity:{},
  }});
  const data=new Map([['active',active],['admin:published:'+active.fingerprint,active],['admin-browser:session:'+await hash(adminToken),{staffId:'OWNER-TEST',expiresAt:new Date(Date.now()+60000).toISOString()}]]);
  let tail=Promise.resolve();
  const storage={get:async key=>structuredClone(data.get(key)),put:async(key,value)=>{data.set(key,structuredClone(value));},delete:async key=>data.delete(key),
    transaction(fn){const work=tail.then(()=>fn(storage));tail=work.then(()=>undefined,()=>undefined);return work;}};
  const store=new AdminSyncStore({storage},{});
  const env={ASSETS:{fetch:async()=>new Response('not found',{status:404})},ADMIN_SYNC:{idFromName:name=>name,get:()=>({fetch:request=>store.fetch(request)})}};
  const request=(path,method='GET',body,credential,extra={})=>worker.fetch(new Request(adminOrigin+'/api/mfp-device/'+path+'?'+new URLSearchParams(identity),{method,headers:{'content-type':'application/json',...(credential?{'x-mfp-device-credential':credential}:{}),...extra},...(body?{body:JSON.stringify(body)}:{})}),env);
  const approve=()=>request('approval','POST',identity,undefined,{'origin':adminOrigin,'sec-fetch-site':'same-origin','x-mfk-admin-session':adminToken});
  const pair=async()=>{const approval=await approve();expect(approval.status).toBe(201);const {pairingCode}=await approval.json();const response=await request('pair','POST',{...identity,pairingCode});expect(response.status).toBe(201);return response.json();};
  return {active,data,request,pair,store,env};
}

describe('Device Bootstrap server security acceptance',()=>{
  it('revoked device cannot retain legacy SMT authorization while old ACK remains as Applied evidence',async()=>{
    const h=await harness(),{credential,authorization}=await h.pair();
    const ack={schema:'MFK_ADMIN_CONFIG_ACK_V1',...identity,revision:7,fingerprint:h.active.fingerprint,publishedAt:h.active.publishedAt,appliedAt:new Date().toISOString(),disposition:'APPLIED'};
    h.data.set('acks',{[identity.deviceId]:ack});
    const legacy=()=>h.store.fetch(new Request('https://internal/authorize-smt-device?'+new URLSearchParams({storeId:identity.storeId,deviceId:identity.deviceId}),{headers:{origin:smtOrigin}}));
    expect((await legacy()).status).toBe(200);
    const revoked=await h.request('revoke','POST',{...identity,expectedRevision:authorization.revision},credential);
    expect(revoked.status).toBe(200);
    expect(h.data.get('acks')[identity.deviceId]).toEqual(ack);
    expect((await legacy()).status).toBe(401);
  });

  it('real Admin canonical reader accepts browser-safe readback while retaining canonical source fingerprint',async()=>{
    const h=await harness();
    const originalFetch=globalThis.fetch;
    let browserBody;
    globalThis.fetch=async(input,init)=>{
      const raw=typeof input==='string'||input instanceof URL?String(input):input.url;
      const url=raw.startsWith('http')?raw:adminOrigin+raw;
      const request=new Request(url,init);
      const response=await worker.fetch(request,h.env);
      if(new URL(url).pathname==='/api/admin-browser/active'){
        browserBody=await response.clone().json();
      }
      return response;
    };
    try{
      const readback=await readV3CanonicalAdminActive({storeId:'MF01',sessionToken:adminToken});
      expect(readback.schema).toBe('MFK_ADMIN_BROWSER_ACTIVE_READBACK_V1');
      expect(readback.sourceRevision).toBe(h.active.revision);
      expect(readback.revision).toBe(h.active.revision);
      expect(readback.sourceFingerprint).toBe(h.active.fingerprint);
      expect(readback.fingerprint).toBe(h.active.fingerprint);
      expect(readback.publishedAt).toBe(h.active.publishedAt);
      expect(readback.adminFingerprint).toBe(h.active.adminFingerprint);
      expect(JSON.stringify(readback)).not.toMatch(/pinVerifier|hashHex|saltHex|providerSecret|providerSecrets|credentialHash|apiKey|accessToken|refreshToken/i);
      expect(JSON.stringify(browserBody)).not.toMatch(/pinVerifier|hashHex|saltHex|providerSecret|providerSecrets|credentialHash|apiKey|accessToken|refreshToken/i);
      expect(browserBody.sourceFingerprint).toBe(h.active.fingerprint);
      expect(browserBody.sourceRevision).toBe(h.active.revision);
      expect(JSON.stringify(h.data.get('active'))).toContain('pinVerifier');
      expect(h.data.get('active')).toEqual(h.active);
      // Existing draft/publish consumers read .fingerprint as their optimistic-lock base.
      // The browser contract aliases it only to the canonical source fingerprint; it is never recomputed from the sanitized snapshot.
      const draftBaseFingerprint=readback.fingerprint;
      expect(draftBaseFingerprint).toBe(h.active.fingerprint);
      expect(draftBaseFingerprint).toBe(readback.sourceFingerprint);
    }finally{
      globalThis.fetch=originalFetch;
    }
  });
});
