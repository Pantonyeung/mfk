import {describe,expect,it,vi} from 'vitest';
import worker,{AdminSyncStore} from '../worker.ts';
import {readProductMedia,uploadProductMedia,type ProductMediaStorage} from '../product-media.ts';
import {createMfkAdminConfigEnvelope} from '../../contracts/admin-config-sync-v1.ts';
import {applyFormalProductMedia,formalProductMediaBaseline} from '../../v3admin/src/formal-product-media.ts';

function storage(){
  const objects=new Map<string,{bytes:ArrayBuffer;options:any}>();
  const bucket:ProductMediaStorage={
    put:vi.fn(async(key,bytes,options)=>{objects.set(key,{bytes,options});}),
    get:vi.fn(async key=>{const object=objects.get(key);return object?{body:object.bytes,httpMetadata:object.options.httpMetadata,customMetadata:object.options.customMetadata,httpEtag:'fixture-etag'}:null;}),
  };
  return {objects,bucket};
}
const origin='https://admin.morefunos.com';
const fileBytes=new Uint8Array([137,80,78,71,13,10,26,10,1,2,3]);
const upload=()=>new Request(origin+'/api/admin/product-media?storeId=MF01&productId=p1&surface=CUSTOMER',{method:'POST',headers:{'content-type':'image/png'},body:fileBytes});

describe('existing Admin product media storage seam',()=>{
  it('uploads exact bytes and returns a readable content-addressed media reference',async()=>{
    const {bucket,objects}=storage();
    const response=await uploadProductMedia(upload(),bucket,{storeId:'MF01',productId:'p1',surface:'CUSTOMER'});
    expect(response.status).toBe(201);
    const result=await response.json();
    expect(result).toMatchObject({state:'UPLOADED',storage:'R2',surface:'CUSTOMER'});
    expect(result.objectKey).toMatch(/^product-media\/MF01\/p1\/customer\/[0-9a-f]{64}\.png$/);
    const read=await readProductMedia(new Request(result.mediaUrl),bucket);
    expect(read.headers.get('content-type')).toBe('image/png');
    expect(new Uint8Array(await read.arrayBuffer())).toEqual(fileBytes);
    expect(objects.get(result.objectKey)?.options.customMetadata.sha256).toBe(result.sha256);
    const head=await readProductMedia(new Request(result.mediaUrl,{method:'HEAD'}),bucket);
    expect(await head.text()).toBe('');expect(head.headers.get('etag')).toBe('fixture-etag');
    await uploadProductMedia(upload(),bucket,{storeId:'MF01',productId:'p1',surface:'CUSTOMER'});
    expect(objects.size).toBe(1);
  });
  it('reports unbound or failed storage without reporting upload success',async()=>{
    const missing=await uploadProductMedia(upload(),undefined,{storeId:'MF01',productId:'p1',surface:'CUSTOMER'});
    expect(missing.status).toBe(503);expect(await missing.json()).toEqual({code:'PRODUCT_MEDIA_STORAGE_UNBOUND'});
    const {bucket}=storage();vi.mocked(bucket.put).mockRejectedValueOnce(new Error('storage unavailable'));
    const failed=await uploadProductMedia(upload(),bucket,{storeId:'MF01',productId:'p1',surface:'CUSTOMER'});
    expect(failed.status).toBe(502);expect(await failed.json()).toEqual({code:'PRODUCT_MEDIA_UPLOAD_FAILED'});
  });
  it('uses the existing server draft for newly created product identity and leaves its snapshot unchanged',async()=>{
    const {bucket}=storage();
    const draft={storeId:'MF01',snapshot:{catalog:{products:[{id:'p1',productCode:'AUTO-1'}]},marker:'unchanged'}};
    const read=vi.fn(async()=>new Response(JSON.stringify(draft)));
    const env={PRODUCT_MEDIA:bucket,ADMIN_SYNC:{idFromName:()=> 'existing-store',get:()=>({fetch:read})}};
    const response=await worker.fetch(upload(),env);
    expect(response.status).toBe(201);expect(new URL(read.mock.calls[0][0].url).pathname).toBe('/admin-browser/draft');
    expect(draft.snapshot).toEqual({catalog:{products:[{id:'p1',productCode:'AUTO-1'}]},marker:'unchanged'});
    const result=await response.json();
    const retrieved=await worker.fetch(new Request(result.mediaUrl),env);
    expect(new Uint8Array(await retrieved.arrayBuffer())).toEqual(fileBytes);
  });
  it('persists uploaded references through the same draft/publisher and reads them after Store reconstruction',async()=>{
    const {bucket}=storage();
    const snapshot={catalog:{categories:[],products:[{id:'p1',productCode:'AUTO-1',name:'Product',basePrice:'12.00',unknown:'kept'}],modifierGroups:[],combos:[],comboPools:[]},printRules:{kept:true}};
    const active=createMfkAdminConfigEnvelope({storeId:'MF01',revision:3,publishedAt:'2026-10-01T00:00:00Z',adminFingerprint:'fixture',snapshot});
    const values=new Map<string,any>([['active',active]]);
    const state={storage:{get:async(key:string)=>values.get(key),put:async(key:string,value:unknown)=>{values.set(key,value);},delete:async(key:string)=>{values.delete(key);}},getWebSockets:()=>[]};
    const makeStore=()=>{
      const store=new AdminSyncStore(state,{});
      store.readOwnerSession=async()=>null;
      store.readAdminBrowserSession=async()=>({staffId:'fixture',role:'OWNER',permissions:['PUBLISH_CONFIG']});
      return store;
    };
    const store=makeStore(),env={PRODUCT_MEDIA:bucket,ADMIN_SYNC:{idFromName:()=> 'same-store',get:()=>({fetch:(request:Request)=>store.fetch(request)})}};
    const result=await (await worker.fetch(upload(),env)).json();
    const updated=applyFormalProductMedia(snapshot,'p1',{CUSTOMER:result},formalProductMediaBaseline(snapshot,'p1'));
    const savedResponse=await store.fetch(new Request(origin+'/admin-browser/draft?storeId=MF01',{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify({baseFingerprint:active.fingerprint,basePublishedAt:active.publishedAt,snapshot:updated})}));
    expect(savedResponse.status).toBe(200);const draft=await savedResponse.json();
    const publishResponse=await store.fetch(new Request(origin+'/admin-browser/draft/publish?storeId=MF01',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({draftId:draft.draftId,expectedDraftRevision:draft.draftRevision})}));
    expect(publishResponse.status).toBe(200);
    const reread=await (await makeStore().fetch(new Request(origin+'/admin-browser/active?storeId=MF01'))).json();
    expect(reread.snapshot.catalog.products[0]).toMatchObject({id:'p1',productCode:'AUTO-1',basePrice:'12.00',imageRef:result.mediaUrl,unknown:'kept'});
    expect(reread.snapshot.productMedia.p1.r2ObjectKey).toBe(result.objectKey);expect(reread.snapshot.printRules).toEqual({kept:true});
    expect(values.has('admin-browser:draft')).toBe(false);
  });
});
