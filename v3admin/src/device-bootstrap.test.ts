import {describe,it,expect} from 'vitest';
import worker,{AdminSyncStore} from '../worker.ts';
import {createMfkAdminConfigEnvelope} from '../../contracts/admin-config-sync-v1.ts';
import {createStaffPinVerifier} from '../../contracts/staff-auth-v1.ts';

const identity={storeId:'MF01',deviceId:'PAD-TEST',installationId:'INSTALL-TEST',deviceClass:'PAD'};
const origin='https://admin.morefunos.com';
const adminToken='synthetic-admin-session-'.repeat(3);
const hash=async(value:string)=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)))].map(v=>v.toString(16).padStart(2,'0')).join('');
async function harness(){
  const pinVerifier=await createStaffPinVerifier('2468');
  const active=createMfkAdminConfigEnvelope({storeId:'MF01',revision:7,publishedAt:'2026-10-05T00:00:00.000Z',adminFingerprint:'test',snapshot:{
    catalog:{products:[]},posTenders:{schema:'MFK_POS_TENDER_POLICY_V1',revision:1,tenders:[{id:'CASH',label:'Cash',kind:'CASH',enabled:true}]},
    staffAuth:{staff:[{staffId:'OWNER-TEST',loginId:'owner',name:'Test Owner',role:'OWNER',scope:'STORE',active:true,permissions:['ORDER_CREATE'],pinVerifier,adminLogin:true,providerSecret:'must-not-project'}]},
    providerSecrets:{secret:'top-level-must-not-project'},availability:{},capacity:{},
  }});
  const data=new Map<string,unknown>([['active',active],['admin:published:'+active.fingerprint,active],['admin-browser:session:'+await hash(adminToken),{staffId:'OWNER-TEST',expiresAt:new Date(Date.now()+60000).toISOString()}]]);
  let tail=Promise.resolve();
  const storage={get:async(key:string)=>structuredClone(data.get(key)),put:async(key:string,value:unknown)=>{data.set(key,structuredClone(value));},delete:async(key:string)=>data.delete(key),
    transaction<T>(fn:(txn:typeof storage)=>Promise<T>):Promise<T>{const work=tail.then(()=>fn(storage));tail=work.then(()=>undefined,()=>undefined);return work;}};
  const store=new AdminSyncStore({storage},{});
  const env={ASSETS:{fetch:async()=>new Response('not found',{status:404})},ADMIN_SYNC:{idFromName:(name:string)=>name,get:()=>({fetch:(request:Request)=>store.fetch(request)})}};
  const request=(path:string,method='GET',body?:unknown,credential?:string,extra:Record<string,string>={})=>worker.fetch(new Request(origin+'/api/mfp-device/'+path+'?'+new URLSearchParams(identity),{method,headers:{'content-type':'application/json',...(credential?{'x-mfp-device-credential':credential}:{}),...extra},...(body?{body:JSON.stringify(body)}:{})}),env);
  const approve=()=>request('approval','POST',identity,undefined,{'origin':origin,'sec-fetch-site':'same-origin','x-mfk-admin-session':adminToken});
  const pair=async()=>{const approval=await approve();expect(approval.status).toBe(201);const {pairingCode}=await approval.json();const response=await request('pair','POST',{...identity,pairingCode});expect(response.status).toBe(201);return {pairingCode,...await response.json()};};
  return {active,data,request,approve,pair,store,pinVerifier};
}

describe('Device Bootstrap + native projections',()=>{
  it('unpaired device cannot read either projection even with a fake ACK',async()=>{const h=await harness();h.data.set('acks',{[identity.deviceId]:{synthetic:true}});for(const path of ['business','security'])expect((await h.request(path)).status).toBe(401);});
  it('requires explicit Owner approval and consumes code once, including concurrent replay',async()=>{const h=await harness();expect((await h.request('approval','POST',identity)).status).toBe(401);const {pairingCode}=await (await h.approve()).json();const replies=await Promise.all([h.request('pair','POST',{...identity,pairingCode}),h.request('pair','POST',{...identity,pairingCode})]);expect(replies.map(r=>r.status).sort()).toEqual([201,401]);});
  it('paired/no ACK reads same-source privacy projections and verifiable separate digests',async()=>{
    const h=await harness(),{credential}=await h.pair();expect(h.data.has('acks')).toBe(false);
    const business=await (await h.request('business','GET',undefined,credential)).json(),security=await (await h.request('security','GET',undefined,credential)).json();
    expect(business.schema).toBe('MFP_NATIVE_BUSINESS_CONFIG_V1');expect(security.schema).toBe('MFP_NATIVE_SECURITY_CONFIG_V1');
    for(const projection of [business,security]){expect(projection.sourceRevision).toBe(7);expect(projection.sourceFingerprint).toBe(h.active.fingerprint);expect(projection.digest).toBe('sha256:'+await hash(['MFP_NATIVE_PROJECTION_DIGEST_V1',projection.schema,projection.storeId,projection.sourceRevision,projection.sourceFingerprint,projection.publishedAt,projection.adminFingerprint,projection.payloadJson].join('\n')));}
    expect(JSON.stringify(business)).not.toMatch(/pinVerifier|providerSecret|staffAuth|hashHex|must-not-project/);
    const staff=JSON.parse(security.payloadJson).staff[0];expect(Object.keys(staff).sort()).toEqual(['active','displayName','loginId','permissions','pinVerifier','role','scope','staffId'].sort());expect(staff.pinVerifier).toEqual(h.pinVerifier);
    expect(business.digest).not.toBe(security.digest);expect(JSON.stringify(security)).not.toContain('providerSecret');
  });
  it.each(['origin','sec-fetch-site'])('rejects browser request with %s even when credential is valid',async header=>{const h=await harness(),{credential}=await h.pair();for(const path of ['business','security'])expect((await h.request(path,'GET',undefined,credential,{[header]:header==='origin'?'https://appassets.androidplatform.net':'none'})).status).toBe(403);});
  it('wrong tuple, pairing expiry and replay fail closed',async()=>{const h=await harness();const {pairingCode}=await (await h.approve()).json();for(const key of ['storeId','deviceId','installationId','deviceClass']){const response=await h.request('pair','POST',{...identity,[key]:'WRONG',pairingCode});expect(response.status).toBeGreaterThanOrEqual(400);}const pairingKey=[...h.data.keys()].find(k=>k.startsWith('mfp:pair:'))!;h.data.set(pairingKey,{...(h.data.get(pairingKey) as object),expiresAt:0});expect((await h.request('pair','POST',{...identity,pairingCode})).status).toBe(401);});
  it('readback/revoke invalidate leaked credential, independent of ACK and staff session',async()=>{const h=await harness(),{credential,authorization}=await h.pair();expect((await h.request('readback','GET',undefined,credential)).status).toBe(200);h.data.delete('acks');expect((await h.request('security','GET',undefined,credential)).status).toBe(200);expect([...h.data.keys()].some(k=>k.startsWith('staff:session:'))).toBe(false);const revoked=await h.request('revoke','POST',{...identity,expectedRevision:authorization.revision},credential);expect(revoked.status).toBe(200);for(const path of ['business','security'])expect((await h.request(path,'GET',undefined,credential)).status).toBe(401);expect((await (await h.request('readback','GET',undefined,credential)).json()).authorization.status).toBe('REVOKED');expect((await h.request('pair','POST',{...identity,pairingCode:'0'.repeat(64)})).status).toBe(401);});
  it('never admits credential for another device/installation and never echoes it in readback',async()=>{const h=await harness(),{credential}=await h.pair();const url='https://internal/mfp-device/security?'+new URLSearchParams({...identity,installationId:'OTHER'});expect((await h.store.fetch(new Request(url,{headers:{'x-mfp-device-credential':credential}}))).status).toBe(401);const read=await (await h.request('readback','GET',undefined,credential)).json();expect(JSON.stringify(read)).not.toContain(credential);expect(JSON.stringify([...h.data.values()])).not.toContain(credential);});
  it('binds ACK to authenticated device, canonical revision/time and both projection digests',async()=>{const h=await harness(),{credential}=await h.pair();const business=await (await h.request('business','GET',undefined,credential)).json(),security=await (await h.request('security','GET',undefined,credential)).json();const ack={schema:'MFK_ADMIN_CONFIG_ACK_V1',...identity,revision:7,fingerprint:h.active.fingerprint,publishedAt:h.active.publishedAt,appliedAt:new Date().toISOString(),disposition:'APPLIED',businessDigest:business.digest,securityDigest:security.digest};expect((await h.request('ack','POST',{...ack,revision:99},credential)).status).toBe(409);expect(h.data.has('acks')).toBe(false);expect((await h.request('ack','POST',ack,credential)).status).toBe(200);expect(h.data.has('acks')).toBe(true);});

  it('revoked device cannot retain legacy SMT authorization even when old ACK remains',async()=>{
    const h=await harness(),{credential,authorization}=await h.pair();
    const ack={schema:'MFK_ADMIN_CONFIG_ACK_V1',...identity,revision:7,fingerprint:h.active.fingerprint,publishedAt:h.active.publishedAt,appliedAt:new Date().toISOString(),disposition:'APPLIED'};
    h.data.set('acks',{[identity.deviceId]:ack});
    const legacy=()=>h.store.fetch(new Request('https://internal/authorize-smt-device?'+new URLSearchParams({storeId:identity.storeId,deviceId:identity.deviceId}),{headers:{origin:'https://appassets.androidplatform.net'}}));
    expect((await legacy()).status).toBe(200);
    const revoked=await h.request('revoke','POST',{...identity,expectedRevision:authorization.revision},credential);expect(revoked.status).toBe(200);
    expect((h.data.get('acks') as Record<string,unknown>)[identity.deviceId]).toEqual(ack);
    expect((await legacy()).status).toBe(401);
  });

  it('admin browser active readback excludes private auth material but preserves canonical attribution',async()=>{
    const h=await harness();
    const response=await h.store.fetch(new Request('https://internal/admin-browser/active?storeId=MF01',{headers:{'x-mfk-admin-session':adminToken}}));
    expect(response.status).toBe(200);
    const body=await response.json();
    expect(body.revision).toBe(h.active.revision);
    expect(body.fingerprint).toBe(h.active.fingerprint);
    expect(body.publishedAt).toBe(h.active.publishedAt);
    const encoded=JSON.stringify(body);
    expect(encoded).not.toMatch(/pinVerifier|hashHex|saltHex|providerSecret|providerSecrets|credentialHash|apiKey|accessToken|refreshToken/i);
    expect(JSON.stringify(h.data.get('active'))).toContain('pinVerifier');
  });

  it('rejects mixed publish identity and sensitive extension in business allowlist',async()=>{const h=await harness(),{credential}=await h.pair();const requested=new Request('https://internal/mfp-device/security?'+new URLSearchParams({...identity,sourceFingerprint:'other'}),{headers:{'x-mfp-device-credential':credential}});expect((await h.store.fetch(requested)).status).toBe(409);h.data.set('active',createMfkAdminConfigEnvelope({...h.active,snapshot:{...h.active.snapshot,catalog:{products:[{id:'p',apiKey:'do-not-send'}]}}}));const response=await h.request('business','GET',undefined,credential);expect(response.status).toBe(422);expect(await response.text()).not.toContain('do-not-send');});
});
