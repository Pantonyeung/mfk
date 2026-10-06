import {readFileSync} from 'node:fs';
import {afterEach,describe,expect,it,vi} from 'vitest';
import {CustomerRuntimeStore} from '../customer-runtime.ts';
import {createCloudCustomerRuntimePort} from '../../v2customer/src/cloud-runtime.ts';

function storeWith(values:Record<string,unknown>={},connected=true){
  const data=new Map(Object.entries(values));
  return new CustomerRuntimeStore({
    storage:{
      get:async(key:string)=>data.get(key),
      put:async(key:string,value:unknown)=>{data.set(key,value);},
      list:async()=>new Map(),
    },
    getWebSockets:()=>connected?[{}]:[],
  },{});
}

const intent={
  submissionId:'SUB-IDLE-1',
  menuRevision:'R1',
  idempotencyKey:'customer-order:SUB-IDLE-1',
  createdAt:'2026-10-06T00:00:00.000Z',
  updatedAt:'2026-10-06T00:00:00.000Z',
  state:'PENDING' as const,
  cart:[],
  checkout:{name:'Customer',phone:'91234567',paymentMethod:'PAY_AT_STORE' as const},
  fallbackReference:'SUB-IDLE-1',
};

afterEach(()=>{
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('Customer idle readiness hotfix',()=>{
  it('keeps a reachable event-driven runtime eligible after more than 15 seconds without an order pull',async()=>{
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-06T00:00:16.500Z'));
    const store=storeWith({
      'diag:lastOrderPull':{at:'2026-10-06T00:00:00.000Z',count:0,submissionIds:[]},
    });
    const response=await store.fetch(new Request('https://internal/public/channel-health'));
    const body=await response.json() as Record<string,unknown>;
    expect(response.status).toBe(200);
    expect(body).toMatchObject({
      reachable:true,
      reachabilitySource:'MFP_CUSTOMER_PRESENCE_WS',
    });
    expect(Number(body.ageMs)).toBeGreaterThan(15_000);
    vi.useRealTimers();
  });

  it('does not require a manual refresh or any previous pull while the authenticated MFP presence socket is connected',async()=>{
    const response=await storeWith().fetch(new Request('https://internal/public/channel-health'));
    expect(await response.json()).toMatchObject({
      reachable:true,
      reachabilitySource:'MFP_CUSTOMER_PRESENCE_WS',
      ageMs:null,
      lastOrderPull:null,
    });
  });

  it('reports cloud-up/store-down as unreachable when no authenticated MFP presence socket exists',async()=>{
    const response=await storeWith({},false).fetch(new Request('https://internal/public/channel-health'));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      reachable:false,
      reachabilitySource:'MFP_CUSTOMER_PRESENCE_WS',
    });
  });

  it('lets a healthy probe proceed to the existing one-shot Customer submit with the same identity',async()=>{
    vi.stubGlobal('window',{setTimeout,clearTimeout});
    const calls:string[]=[];
    const bodies:string[]=[];
    vi.stubGlobal('fetch',vi.fn(async(input:RequestInfo|URL,init?:RequestInit)=>{
      const url=String(input);calls.push(url);
      if(url.includes('/api/customer/channel-health')){
        return new Response(JSON.stringify({reachable:true,reachabilitySource:'MFP_CUSTOMER_PRESENCE_WS'}),{status:200,headers:{'content-type':'application/json'}});
      }
      if(url.includes('/api/customer/orders/submit')){
        bodies.push(String(init?.body||''));
        return new Response(JSON.stringify({state:'PENDING',submissionId:intent.submissionId}),{status:202,headers:{'content-type':'application/json'}});
      }
      throw new Error('unexpected request');
    }));
    const result=await createCloudCustomerRuntimePort().submitOrder!(intent);
    expect(result).toMatchObject({state:'UNKNOWN',readbackCode:'PENDING'});
    expect(calls.filter(url=>url.includes('/api/customer/channel-health'))).toHaveLength(1);
    expect(calls.filter(url=>url.includes('/api/customer/orders/submit'))).toHaveLength(1);
    expect(JSON.parse(bodies[0]!)).toMatchObject({
      submissionId:intent.submissionId,
      idempotencyKey:intent.idempotencyKey,
      checkout:{paymentMethod:'PAY_AT_STORE'},
    });
  });

  it('still blocks truthfully when the reachability request itself is disconnected',async()=>{
    vi.stubGlobal('window',{setTimeout,clearTimeout});
    vi.stubGlobal('fetch',vi.fn(async()=>{throw new TypeError('network unreachable');}));
    const result=await createCloudCustomerRuntimePort().probeOrderBackend!();
    expect(result).toMatchObject({reachable:false,attempts:3});
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it('introduces no interval, heartbeat or periodic order-pull workaround',()=>{
    const client=readFileSync(new URL('../../v2customer/src/cloud-runtime.ts',import.meta.url),'utf8');
    const server=readFileSync(new URL('../customer-runtime.ts',import.meta.url),'utf8');
    const provider=readFileSync(new URL('../../v3smt/src/customer-formal-provider.ts',import.meta.url),'utf8');
    expect(client).not.toMatch(/setInterval\s*\(/);
    expect(client).not.toMatch(/\/smt\/orders\/pending/);
    expect(server).not.toMatch(/const\s+reachable\s*=\s*ageMs[^\n]*15000/);
    expect(server).toMatch(/getWebSockets/);
    expect(provider).toMatch(/\/api\/customer\/smt\/presence/);
  });
});
