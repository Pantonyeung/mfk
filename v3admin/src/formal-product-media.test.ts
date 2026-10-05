import {afterEach,describe,expect,it,vi} from 'vitest';
import {applyFormalProductMedia,formalProductMediaBaseline,readFormalProductMedia} from './formal-product-media.ts';
import {uploadFormalProductMedia,type ProductMediaUploadResult} from './product-media-api.ts';
import {productRecordsFromSnapshot} from './product-list.tsx';
import {createMfkAdminConfigEnvelope} from '../../contracts/admin-config-sync-v1.ts';
import {readV3FormalDraft,publishV3FormalDraft,type V3FormalAdminDraft} from './formal-draft.tsx';
import {createInitialFormalPosTenders} from './formal-pos-tenders.ts';

export const customerUpload:ProductMediaUploadResult={state:'UPLOADED',storage:'R2',objectKey:'product-media/MF01/p1/customer/hash.png',mediaUrl:'https://admin.morefunos.com/media/products?ref=customer',sha256:'sha-customer',surface:'CUSTOMER',uploadedAt:'2026-10-05T16:00:00Z'};
const keetaUpload={...customerUpload,objectKey:'product-media/MF01/p1/keeta/hash.png',mediaUrl:'https://admin.morefunos.com/media/products?ref=keeta',sha256:'sha-keeta',surface:'KEETA' as const};
const source=()=>({catalog:{categories:[{id:'food',name:'Food',active:true}],products:[{id:'p1',productCode:'AUTO-1',name:'Product',categoryId:'food',basePrice:'12.00',imageRef:'old',unknown:'keep'}],modifierGroups:[],combos:[],comboPools:[],unknown:'catalog-keep'},productMedia:{p1:{publicUrl:'old',keetaImageUrl:'old-keeta',d1MediaRef:'legacy-ref',unknown:{keep:true}},other:{publicUrl:'other'}},printRules:{keep:true}});
afterEach(()=>vi.unstubAllGlobals());
describe('formal product image references',()=>{
  it('updates existing image fields atomically and keeps identity, price, other products and raw extensions',()=>{
    const before=source();
    const next=applyFormalProductMedia(before,'p1',{CUSTOMER:customerUpload,KEETA:keetaUpload},formalProductMediaBaseline(before,'p1'));
    expect(next.catalog.products[0]).toMatchObject({id:'p1',productCode:'AUTO-1',basePrice:'12.00',imageRef:customerUpload.mediaUrl,unknown:'keep'});
    expect(next.productMedia.p1).toMatchObject({publicUrl:customerUpload.mediaUrl,canonicalImageRef:customerUpload.mediaUrl,r2ObjectKey:customerUpload.objectKey,keetaImageUrl:keetaUpload.mediaUrl,d1MediaRef:'legacy-ref',unknown:{keep:true}});
    expect(next.productMedia.other).toBe(before.productMedia.other);expect(next.printRules).toBe(before.printRules);
    expect(readFormalProductMedia(next,'p1')).toEqual({customerUrl:customerUpload.mediaUrl,keetaUrl:keetaUpload.mediaUrl});
    expect(productRecordsFromSnapshot(next)[0].imageUrl).toBe(customerUpload.mediaUrl);
    expect(before.catalog.products[0].imageRef).toBe('old');
    expect(applyFormalProductMedia(before,'p1',{},formalProductMediaBaseline(before,'p1'))).toBe(before);
    expect(()=>applyFormalProductMedia(next,'p1',{CUSTOMER:customerUpload},formalProductMediaBaseline(before,'p1'))).toThrow('FORMAL_PRODUCT_MEDIA_STALE');
  });
  it('reads saved media from the existing server draft and publishes through the existing endpoint',async()=>{
    const before=createInitialFormalPosTenders(source()),snapshot=applyFormalProductMedia(before,'p1',{CUSTOMER:customerUpload},formalProductMediaBaseline(before,'p1'));
    const canonical=createMfkAdminConfigEnvelope({storeId:'MF01',revision:1,publishedAt:'2026-10-05T00:00:00Z',adminFingerprint:'fixture',snapshot:before});
    const draft:V3FormalAdminDraft={schema:'MFK_ADMIN_DRAFT_V1',storeId:'MF01',draftId:'existing-draft',baseFingerprint:canonical.fingerprint,basePublishedAt:canonical.publishedAt,draftRevision:2,snapshot,updatedAt:'2026-10-05T16:00:00Z',updatedByStaffId:'fixture'};
    const fetcher=vi.fn(async(_url:RequestInfo|URL,init?:RequestInit)=>new Response(JSON.stringify(init?.method==='POST'?{state:'PUBLISHED',active:{snapshot:draft.snapshot}}:draft)));
    vi.stubGlobal('fetch',fetcher);
    const reread=await readV3FormalDraft({storeId:'MF01'});
    expect(readFormalProductMedia(reread!.snapshot,'p1').customerUrl).toBe(customerUpload.mediaUrl);
    const published=await publishV3FormalDraft({storeId:'MF01',canonical,draft:reread!});
    expect((published.active as any).snapshot.productMedia.p1.publicUrl).toBe(customerUpload.mediaUrl);
    expect(String(fetcher.mock.calls[1][0])).toContain('/api/admin-browser/draft/publish?storeId=MF01');
    expect(JSON.parse(String(fetcher.mock.calls[1][1]?.body))).toEqual({draftId:'existing-draft',expectedDraftRevision:2});
  });
  it('sends the selected file with the current Admin cookie transport and exposes unbound storage clearly',async()=>{
    const file=new File([new Uint8Array([1,2,3])],'product.png',{type:'image/png'});
    const fetcher=vi.fn(async()=>new Response(JSON.stringify(customerUpload),{status:201}));vi.stubGlobal('fetch',fetcher);
    expect(await uploadFormalProductMedia({storeId:'MF01',productId:'p1',surface:'CUSTOMER',file})).toEqual(customerUpload);
    expect(fetcher.mock.calls[0][1]).toMatchObject({credentials:'include',method:'POST',body:file,headers:{'content-type':'image/png'}});
    fetcher.mockResolvedValueOnce(new Response(JSON.stringify({code:'PRODUCT_MEDIA_STORAGE_UNBOUND'}),{status:503}));
    await expect(uploadFormalProductMedia({storeId:'MF01',productId:'p1',surface:'CUSTOMER',file})).rejects.toThrow('PRODUCT_MEDIA_STORAGE_UNBOUND');
  });
});
