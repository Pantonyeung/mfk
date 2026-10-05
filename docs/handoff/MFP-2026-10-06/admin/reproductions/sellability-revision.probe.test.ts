import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';

// The real runtime and persistence are exercised. Printing/cloud projection is outside this probe.
vi.mock('../../../../../v2local/src/runtime/projection-outbox.ts',()=>({
  queueOrderProjection:vi.fn(),queueRuntimeSellabilityProjection:vi.fn(),
}));

const KEY='mfk.v2local.runtime.v1';
class MemoryStorage {
  readonly values=new Map<string,string>();
  getItem(key:string){return this.values.get(key)??null;}
  setItem(key:string,value:string){this.values.set(key,String(value));}
  removeItem(key:string){this.values.delete(key);}
  clear(){this.values.clear();}
}
let storage:MemoryStorage;
beforeEach(()=>{
  vi.resetModules();vi.useFakeTimers();vi.setSystemTime(new Date('2026-10-05T12:00:00Z'));
  storage=new MemoryStorage();
  storage.setItem(KEY,JSON.stringify({orders:[],holds:[],availability:{riceball:'available',tuna:'available'},availabilityBusinessDate:'2026-10-05',diningRevision:7}));
  vi.stubGlobal('localStorage',storage);
  vi.stubGlobal('fetch',vi.fn(()=>{throw new Error('probe has no live transport');}));
});
afterEach(()=>{vi.useRealTimers();vi.unstubAllGlobals();});
const load=()=>import('../../../../../v2local/src/runtime/local-runtime.ts');
const status=(view:{nodes:readonly {nodeId:string;status:string}[]},id='riceball')=>view.nodes.find(row=>row.nodeId===id)?.status;

describe('read-only reproduction of the actual main sellability revision bug',()=>{
  it('a stale first view overwrites a newer saved status and every revision remains 1',async()=>{
    const {localRuntime}=await load();
    const firstView=await localRuntime.readAvailability!();
    const changed=await localRuntime.setAvailability!('riceball','paused',firstView.revision);
    expect(status(changed)).toBe('paused');
    const staleOverwrite=await localRuntime.setAvailability!('riceball','available',firstView.revision);
    expect(status(staleOverwrite)).toBe('available');
    expect([firstView.revision,changed.revision,staleOverwrite.revision]).toEqual([1,1,1]);
    expect(JSON.parse(storage.getItem(KEY)!).availability.riceball).toBe('available');
    expect(vi.mocked(fetch)).not.toHaveBeenCalled();
  });
  it('a plainly mismatched expectedRevision and a freshly read revision are both accepted',async()=>{
    const {localRuntime}=await load();
    const mismatch=await localRuntime.setAvailability!('riceball','soldout',999);
    expect(status(mismatch)).toBe('soldout');expect(mismatch.revision).toBe(1);
    const fresh=await localRuntime.readAvailability!();
    const updated=await localRuntime.setAvailability!('riceball','paused',fresh.revision);
    expect(status(updated)).toBe('paused');expect(updated.revision).toBe(1);
    vi.resetModules();const reread=await (await load()).localRuntime.readAvailability!();
    expect(status(reread)).toBe('paused');expect(reread.revision).toBe(1);
    const persisted=JSON.parse(storage.getItem(KEY)!);
    expect(Object.hasOwn(persisted,'availabilityRevision')).toBe(false);
    expect(persisted.diningRevision).toBe(7);
  });
  it('a second loaded view can lose an unrelated newer product change because it saves its old whole envelope',async()=>{
    const first=(await load()).localRuntime;
    vi.resetModules();const second=(await load()).localRuntime;
    const oldSecondView=await second.readAvailability!();
    await first.setAvailability!('riceball','paused',1);
    expect(JSON.parse(storage.getItem(KEY)!).availability.riceball).toBe('paused');
    await second.setAvailability!('tuna','soldout',oldSecondView.revision);
    const persisted=JSON.parse(storage.getItem(KEY)!);
    expect(persisted.availability).toEqual({riceball:'available',tuna:'soldout'});
    expect(persisted.diningRevision).toBe(7);
  });
});
