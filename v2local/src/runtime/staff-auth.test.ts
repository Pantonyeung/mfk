import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {createMfkAdminConfigEnvelope} from '../../../contracts/admin-config-sync-v1.ts';
import {createStaffPinVerifier,projectStaffForRuntime} from '../../../contracts/staff-auth-v1.ts';
import {applyAdminConfigEnvelope} from './admin-config-sync.ts';
import {hasStaffPermission,loginStaff,logoutStaff,readActiveStaffSession,staffAuthRequired} from './staff-auth.ts';

function installStorage(){
  const values=new Map<string,string>();
  Object.defineProperty(globalThis,'localStorage',{
    configurable:true,
    value:{
      getItem:(key:string)=>values.get(key)??null,
      setItem:(key:string,value:string)=>{values.set(key,String(value));},
      removeItem:(key:string)=>{values.delete(key);},
      clear:()=>values.clear(),
      key:(index:number)=>[...values.keys()][index]??null,
      get length(){return values.size;},
    },
  });
}

describe('SMT staff auth',()=>{
  beforeEach(()=>{installStorage();logoutStaff();});
  afterEach(()=>{vi.useRealTimers();vi.unstubAllGlobals();});

  it('requires login when an active PIN verifier exists and creates an in-memory permission context',async()=>{
    const staffAuth=await projectStaffForRuntime([{
      id:'staff-1',name:'店員甲',role:'STAFF',pin:'2468',scope:'STORE',adminLogin:false,active:true,
      permissions:['ORDER_REVIEW'],
    }]);
    applyAdminConfigEnvelope(createMfkAdminConfigEnvelope({
      storeId:'MF01',revision:1,publishedAt:'2026-09-22T10:00:00.000Z',adminFingerprint:'fnv1a32:test',
      snapshot:{catalog:{categories:[],products:[],combos:[],comboPools:[]},staffAuth},
    }));
    expect(staffAuthRequired()).toBe(true);
    expect((await loginStaff('staff-1','1111')).ok).toBe(false);
    const result=await loginStaff('staff-1','2468');
    expect(result.ok).toBe(true);
    expect(readActiveStaffSession()?.staffId).toBe('staff-1');
    expect(hasStaffPermission('ORDER_REVIEW')).toBe(true);
    expect(hasStaffPermission('ORDER_CORRECTION')).toBe(false);
  });

  it('rejects disabled staff',async()=>{
    const verifier=await createStaffPinVerifier('9999');
    applyAdminConfigEnvelope(createMfkAdminConfigEnvelope({
      storeId:'MF01',revision:2,publishedAt:'2026-09-22T10:01:00.000Z',adminFingerprint:'fnv1a32:test2',
      snapshot:{catalog:{categories:[],products:[],combos:[],comboPools:[]},staffAuth:{
        schema:'MFK_STAFF_AUTH_V1',
        staff:[{staffId:'off',name:'停用員工',role:'STAFF',scope:'STORE',adminLogin:false,active:false,permissions:['ORDER_REVIEW'],pinVerifier:verifier}],
      }},
    }));
    expect(staffAuthRequired()).toBe(false);
    expect((await loginStaff('off','9999')).ok).toBe(false);
    expect(readActiveStaffSession()).toBeNull();
  });
  it('restores at 23:59:59, expires at 24:00:00, and persists only non-secret identity time bounds',async()=>{
    vi.useFakeTimers();
    const signedInAtMs=Date.parse('2026-10-05T00:00:00.000Z');
    vi.setSystemTime(signedInAtMs);
    const staffAuth=await projectStaffForRuntime([{
      id:'staff-persist',name:'店員乙',role:'STAFF',pin:'2468',scope:'STORE',adminLogin:false,active:true,
      permissions:['ORDER_REVIEW'],
    }]);
    applyAdminConfigEnvelope(createMfkAdminConfigEnvelope({
      storeId:'MF01',revision:3,publishedAt:'2026-09-22T10:02:00.000Z',adminFingerprint:'fnv1a32:test3',
      snapshot:{catalog:{categories:[],products:[],combos:[],comboPools:[]},staffAuth},
    }));
    expect((await loginStaff('staff-persist','2468')).ok).toBe(true);
    const keys=[...Array(localStorage.length)].map((_,i)=>localStorage.key(i)).filter(Boolean);
    const key=keys.find(value=>String(value).includes('staff-session'));
    expect(key).toBeTruthy();
    const persisted=localStorage.getItem(String(key));
    expect(JSON.parse(String(persisted))).toEqual({
      staffId:'staff-persist',
      signedInAt:'2026-10-05T00:00:00.000Z',
      expiresAt:'2026-10-06T00:00:00.000Z',
    });
    expect(String(persisted)).not.toMatch(/2468|pin|proof|verifier|hash|token|permission/i);

    vi.setSystemTime(signedInAtMs+24*60*60*1000-1000);
    vi.resetModules();
    const reloaded=await import('./staff-auth.ts');
    expect(reloaded.readActiveStaffSession()).toMatchObject({
      staffId:'staff-persist',role:'STAFF',permissions:['ORDER_REVIEW'],
      expiresAt:'2026-10-06T00:00:00.000Z',
    });

    vi.setSystemTime(signedInAtMs+24*60*60*1000);
    expect(reloaded.readActiveStaffSession()).toBeNull();
    expect(localStorage.getItem(String(key))).toBeNull();
  });

  it('clears an authenticated operator immediately when a new snapshot disables that staff member',async()=>{
    vi.stubGlobal('window',{location:{hostname:'localhost',origin:'http://localhost'}});
    vi.resetModules();
    const admin=await import('./admin-config-sync.ts');
    const auth=await import('./staff-auth.ts');
    const activeStaff=await projectStaffForRuntime([{
      id:'staff-disable',name:'店員丙',role:'STAFF',pin:'2468',scope:'STORE',adminLogin:false,active:true,
      permissions:['ORDER_REVIEW'],
    }]);
    admin.applyAdminConfigEnvelope(createMfkAdminConfigEnvelope({
      storeId:'MF01',revision:10,publishedAt:'2026-10-05T01:00:00.000Z',adminFingerprint:'fnv1a32:enabled',
      snapshot:{catalog:{categories:[],products:[],combos:[],comboPools:[]},staffAuth:activeStaff},
    }));
    auth.installStaffSessionInvalidation();
    expect((await auth.loginStaff('staff-disable','2468')).ok).toBe(true);

    const disabledStaff={...activeStaff,staff:activeStaff.staff.map(row=>({...row,active:false}))};
    admin.applyAdminConfigEnvelope(createMfkAdminConfigEnvelope({
      storeId:'MF01',revision:11,publishedAt:'2026-10-05T01:01:00.000Z',adminFingerprint:'fnv1a32:disabled',
      snapshot:{catalog:{categories:[],products:[],combos:[],comboPools:[]},staffAuth:disabledStaff},
    }));

    expect(auth.readActiveStaffSession()).toBeNull();
    expect([...Array(localStorage.length)].map((_,index)=>localStorage.key(index))).not.toContain('mfk:smt:staff-session:v1');
  });

  it('rehydrates authority from the staff snapshot and fails closed on a storage expiry extension',async()=>{
    vi.useFakeTimers();
    const signedInAtMs=Date.parse('2026-10-05T02:00:00.000Z');
    vi.setSystemTime(signedInAtMs);
    const staffAuth=await projectStaffForRuntime([{
      id:'staff-tamper',name:'店員丁',role:'STAFF',pin:'2468',scope:'STORE',adminLogin:false,active:true,
      permissions:[],
    }]);
    applyAdminConfigEnvelope(createMfkAdminConfigEnvelope({
      storeId:'MF01',revision:12,publishedAt:'2026-10-05T02:00:00.000Z',adminFingerprint:'fnv1a32:tamper',
      snapshot:{catalog:{categories:[],products:[],combos:[],comboPools:[]},staffAuth},
    }));
    expect((await loginStaff('staff-tamper','2468')).ok).toBe(true);
    const key=[...Array(localStorage.length)].map((_,index)=>localStorage.key(index)).find(value=>String(value).includes('staff-session'))!;
    const record=JSON.parse(String(localStorage.getItem(String(key))));
    localStorage.setItem(String(key),JSON.stringify({
      ...record,
      role:'OWNER',
      permissions:['PRICE_OVERRIDE'],
    }));

    vi.setSystemTime(signedInAtMs+1000);
    vi.resetModules();
    const reloaded=await import('./staff-auth.ts');
    expect(reloaded.readActiveStaffSession()).toMatchObject({role:'STAFF',permissions:[]});
    expect(JSON.parse(String(localStorage.getItem(String(key))))).toEqual(record);

    localStorage.setItem(String(key),JSON.stringify({
      ...record,
      expiresAt:new Date(signedInAtMs+25*60*60*1000).toISOString(),
    }));
    vi.resetModules();
    const extended=await import('./staff-auth.ts');
    expect(extended.readActiveStaffSession()).toBeNull();
    expect(localStorage.getItem(String(key))).toBeNull();
  });

});
