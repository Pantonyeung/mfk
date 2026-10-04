import {describe,expect,it} from 'vitest';
import {createStaffPinVerifier} from '../../contracts/staff-auth-v1.ts';
import {AdminSyncStore,MFK_REMEMBER_COOKIE,MFK_WEB_SESSION_COOKIE} from '../worker.ts';

function hex(bytes:ArrayBuffer){
  return [...new Uint8Array(bytes)].map(value=>value.toString(16).padStart(2,'0')).join('');
}

async function hmac(hashHex:string,message:string){
  const bytes=new Uint8Array(hashHex.match(/../g)!.map(value=>Number.parseInt(value,16)));
  const key=await crypto.subtle.importKey('raw',bytes,{name:'HMAC',hash:'SHA-256'},false,['sign']);
  return hex(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(message)));
}

function responseCookie(response:Response,name:string){
  const values=typeof (response.headers as any).getSetCookie==='function'
    ?(response.headers as any).getSetCookie() as string[]
    :[String(response.headers.get('set-cookie')||'')];
  const match=values.flatMap(value=>value.split(/,\s*(?=__Host-)/)).find(value=>value.startsWith(name+'='));
  return String(match||'').split(';')[0];
}

async function runtime(){
  const verifier=await createStaffPinVerifier('2468');
  const values=new Map<string,any>([['active',{
    revision:8,
    fingerprint:'mfp-active-fingerprint',
    snapshot:{staffAuth:{staff:[{
      staffId:'staff-1',loginId:'staff-one',name:'店員一',role:'STAFF',scope:'STORE',active:true,adminLogin:false,
      permissions:['ORDER_CREATE'],pinVerifier:verifier,
    }]}}
  }]]);
  const state={storage:{
    get:async(key:string)=>values.get(key),
    put:async(key:string,value:unknown)=>{values.set(key,value);},
    delete:async(key:string)=>{values.delete(key);},
    list:async({prefix}:{prefix:string})=>new Map([...values].filter(([key])=>key.startsWith(prefix))),
  },getWebSockets:()=>[]};
  return{values,verifier,store:new AdminSyncStore(state as any,{})};
}

const headers={
  origin:'https://mfk-smt-web.yeungyi88.workers.dev',
  'sec-fetch-site':'same-origin',
  'x-mfk-csrf':'MFK_IDENTITY_V1',
  'content-type':'application/json',
};

async function login(harness:Awaited<ReturnType<typeof runtime>>,rememberDevice=false){
  const challengeResponse=await harness.store.fetch(new Request('https://internal/identity/mfp/auth/challenge',{
    method:'POST',headers,body:JSON.stringify({loginId:'staff-one'}),
  }));
  const challenge=await challengeResponse.json() as any;
  const proofHex=await hmac(harness.verifier.hashHex,'MFK_IDENTITY_MFP_LOGIN_V1\n'+challenge.challengeId+'\nstaff-one\n'+challenge.nonce);
  const response=await harness.store.fetch(new Request('https://internal/identity/mfp/auth/verify',{
    method:'POST',headers,
    body:JSON.stringify({loginId:'staff-one',challengeId:challenge.challengeId,proofHex,deviceId:'mfp-mobile-1',rememberDevice}),
  }));
  return{
    challengeResponse,
    response,
    body:await response.clone().json() as any,
    sessionCookie:responseCookie(response,MFK_WEB_SESSION_COOKIE),
    rememberedCookie:responseCookie(response,MFK_REMEMBER_COOKIE),
  };
}

describe('canonical MFP Mobile Web Session authority',()=>{
  it('issues a safe MFP_OPERATOR view and derives trusted command identity from the server record',async()=>{
    const harness=await runtime();
    const current=await login(harness);

    expect(current.challengeResponse.status).toBe(201);
    expect(current.response.status).toBe(201);
    expect(current.body).toMatchObject({
      schema:'MFK_IDENTITY_SESSION_V1',state:'AUTHENTICATED',actorId:'staff-1',displayName:'店員一',
      role:'MFP_OPERATOR',deviceId:'mfp-mobile-1',storeId:'MF01',scope:'STORE',
    });
    expect(current.body).not.toHaveProperty('sessionToken');
    expect(current.body).not.toHaveProperty('staffSessionRef');
    expect(current.body).not.toHaveProperty('permissions');

    const readback=await harness.store.fetch(new Request('https://internal/identity/mfp/auth/session',{
      headers:{cookie:current.sessionCookie},
    }));
    expect(readback.status).toBe(200);
    expect(await readback.json()).toEqual(current.body);

    const authorized=await harness.store.fetch(new Request('https://internal/identity/mfp/authorize-command',{
      method:'POST',headers:{...headers,cookie:current.sessionCookie},
      body:JSON.stringify({deviceId:'browser-spoof',actorId:'browser-spoof'}),
    }));
    expect(authorized.status).toBe(200);
    const authority=await authorized.json() as any;
    expect(authority).toMatchObject({
      ok:true,actorId:'staff-1',displayName:'店員一',role:'MFP_OPERATOR',deviceId:'mfp-mobile-1',storeId:'MF01',
    });
    expect(authority.staffSessionRef).toMatch(/^identity:session:[0-9a-f]{64}$/);
    expect(JSON.stringify(authority)).not.toContain('browser-spoof');
    expect(JSON.stringify(authority)).not.toContain(decodeURIComponent(current.sessionCookie.split('=')[1]!));
  });

  it('supports remembered-device Continue without making the remembered credential business authority',async()=>{
    const harness=await runtime();
    const first=await login(harness,true);
    expect(first.rememberedCookie).toContain('__Host-mfk_remember=');

    const available=await harness.store.fetch(new Request('https://internal/identity/mfp/auth/remembered-device',{
      headers:{cookie:first.rememberedCookie},
    }));
    expect(available.status).toBe(200);
    expect(await available.json()).toMatchObject({state:'CONTINUE_AVAILABLE',actorId:'staff-1',deviceId:'mfp-mobile-1'});

    const commandWithRememberOnly=await harness.store.fetch(new Request('https://internal/identity/mfp/authorize-command',{
      method:'POST',headers:{...headers,cookie:first.rememberedCookie},body:'{}',
    }));
    expect(commandWithRememberOnly.status).toBe(401);

    const continued=await harness.store.fetch(new Request('https://internal/identity/mfp/auth/remembered-device',{
      method:'POST',headers:{...headers,cookie:first.rememberedCookie},body:JSON.stringify({deviceId:'mfp-mobile-1'}),
    }));
    expect(continued.status).toBe(201);
    expect(await continued.clone().json()).toMatchObject({role:'MFP_OPERATOR',deviceId:'mfp-mobile-1'});
    expect(responseCookie(continued,MFK_REMEMBER_COOKIE)).not.toBe(first.rememberedCookie);
  });

  it.each([
    ['unknown',async(harness:Awaited<ReturnType<typeof runtime>>,cookie:string)=>'__Host-mfk_session=unknown-session'],
    ['expired',async(harness:Awaited<ReturnType<typeof runtime>>,cookie:string)=>{
      const key=[...harness.values.keys()].find(value=>value.startsWith('identity:session:'))!;
      harness.values.set(key,{...harness.values.get(key),expiresAt:'2020-01-01T00:00:00.000Z'});
      return cookie;
    }],
    ['revoked',async(harness:Awaited<ReturnType<typeof runtime>>,cookie:string)=>{
      harness.values.get('active').snapshot.staffAuth.staff[0].active=false;
      return cookie;
    }],
    ['unauthorized device',async(harness:Awaited<ReturnType<typeof runtime>>,cookie:string)=>{
      const key=[...harness.values.keys()].find(value=>value.startsWith('identity:session:'))!;
      harness.values.set(key,{...harness.values.get(key),deviceId:''});
      return cookie;
    }],
  ])('fails %s closed before returning Store Kernel command authority',async(_label,mutate)=>{
    const harness=await runtime();
    const current=await login(harness);
    const cookie=await mutate(harness,current.sessionCookie);
    const response=await harness.store.fetch(new Request('https://internal/identity/mfp/authorize-command',{
      method:'POST',headers:{...headers,cookie},body:'{}',
    }));
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({code:'MFP_SESSION_UNAUTHORIZED'});
  });
});
