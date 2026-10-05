import React from 'react';
import {act,create} from 'react-test-renderer';
import {afterEach,describe,expect,it,vi} from 'vitest';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import worker,{AdminSyncStore} from '../../v2admin/worker.ts';
import type {ProductMediaStorage} from '../../v2admin/product-media.ts';
import {createMfkAdminConfigEnvelope} from '../../contracts/admin-config-sync-v1.ts';
import {FormalProductEditor} from '../src/formal-product-editor.tsx';
import {FormalProductMediaField} from '../src/product-media-field.tsx';
import {createInitialFormalPosTenders} from '../src/formal-pos-tenders.ts';
import {readFormalProductMedia} from '../src/formal-product-media.ts';
import {V3FormalDraftProvider,v3FormalDraftQueryKey,readV3FormalDraft,publishV3FormalDraft} from '../src/formal-draft.tsx';

// Independent review fixtures only. No network, production bindings or product-code changes.
const origin='https://admin.morefunos.com';
const bytes=new Uint8Array([137,80,78,71,13,10,26,10,33,44,55]);
const text=(node:any):string=>node.children.map((child:any)=>typeof child==='string'?child:text(child)).join('');
const mounted:{tree:any;client:QueryClient}[]=[];
afterEach(async()=>{
  for(const item of mounted.splice(0)){await act(async()=>item.tree.unmount());item.client.clear();}
  vi.unstubAllGlobals();
});

async function fixture(bound=true){
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT',true);
  const snapshot=createInitialFormalPosTenders({
    catalog:{categories:[{id:'food',name:'Food',active:true,position:10}],products:[{
      id:'p1',productCode:'AUTO-1',name:'Product',categoryId:'food',basePrice:'12.00',description:'Original',active:true,
      imageRef:'https://example.test/original.png',modifierGroupIds:[],rawProduct:{keep:true},
    }],modifierGroups:[],combos:[],comboPools:[]},
    optionCenter:{sets:[],productLinks:[]},printRules:{keep:true},
  });
  const canonical=createMfkAdminConfigEnvelope({storeId:'MF01',revision:3,publishedAt:'2026-10-01T00:00:00Z',adminFingerprint:'review-fixture',snapshot});
  const values=new Map<string,any>([['active',canonical]]);
  const objects=new Map<string,{bytes:ArrayBuffer;options:any}>();
  let failNextPut=false;
  const bucket:ProductMediaStorage={
    put:async(key,data,options)=>{if(failNextPut){failNextPut=false;throw new Error('synthetic storage unavailable');}objects.set(key,{bytes:data.slice(0),options});},
    get:async key=>{const object=objects.get(key);return object?{body:object.bytes.slice(0),httpMetadata:object.options.httpMetadata,customMetadata:object.options.customMetadata,httpEtag:'review-etag'}:null;},
  };
  const state={storage:{get:async(key:string)=>values.get(key),put:async(key:string,value:unknown)=>{values.set(key,value);},delete:async(key:string)=>{values.delete(key);}},getWebSockets:()=>[]};
  const makeStore=()=>{
    const store=new AdminSyncStore(state,{});
    store.readOwnerSession=async()=>null;
    store.readAdminBrowserSession=async()=>({staffId:'review-fixture',role:'OWNER',permissions:['PUBLISH_CONFIG']});
    return store;
  };
  let store=makeStore();
  const env={PRODUCT_MEDIA:bound?bucket:undefined,ADMIN_SYNC:{idFromName:()=> 'same-existing-store',get:()=>({fetch:(request:Request)=>store.fetch(request)})}};
  const requests:{path:string;method:string;status?:number}[]=[];
  let latestRequest:Promise<Response>|null=null;
  vi.stubGlobal('fetch',(input:RequestInfo|URL,init?:RequestInit)=>{
    const request=input instanceof Request?new Request(input,init):new Request(new URL(String(input),origin),init);
    const record={path:new URL(request.url).pathname,method:request.method,status:undefined as number|undefined};requests.push(record);
    latestRequest=worker.fetch(request,env).then(response=>{record.status=response.status;return response;});
    return latestRequest;
  });
  const mount=async(active=canonical)=>{
    const client=new QueryClient({defaultOptions:{queries:{enabled:false},mutations:{retry:false}}});
    client.setQueryData(v3FormalDraftQueryKey('MF01'),null);
    const onClose=vi.fn();let tree:any;
    await act(async()=>{tree=create(<QueryClientProvider client={client}><V3FormalDraftProvider canonical={active} storeId='MF01' sessionIdentity='synthetic-review'><FormalProductEditor productId='p1' onClose={onClose}/></V3FormalDraftProvider></QueryClientProvider>);});
    const item={tree,client};mounted.push(item);
    return {tree,client,onClose,unmount:async()=>{await act(async()=>tree.unmount());client.clear();mounted.splice(mounted.indexOf(item),1);}};
  };
  const select=async(tree:any,surface='CUSTOMER')=>{
    const field=tree.root.findAllByType(FormalProductMediaField).find((node:any)=>node.props.surface===surface);
    const target={files:[new File([bytes],'product.png',{type:'image/png'})],value:'selected-file'};
    await act(async()=>{field.findByType('input').props.onChange({currentTarget:target});await latestRequest;});
    expect(target.value).toBe('');
  };
  const save=async(tree:any)=>{await act(async()=>{await tree.root.findAllByType('button').find((node:any)=>node.props.className==='v3-primary').props.onClick();});};
  const image=(tree:any)=>tree.root.findAllByType(FormalProductMediaField).find((node:any)=>node.props.surface==='CUSTOMER').findByType('img').props.src;
  return {canonical,snapshot,values,objects,requests,mount,select,save,image,reconstruct:()=>{store=makeStore();},failNextUpload:()=>{failNextPut=true;}};
}

describe('Worker3 independent Admin image functional review',()=>{
  it('uploads real fixture bytes, saves once, publishes, reconstructs and reopens the same product',async()=>{
    const f=await fixture(),editor=await f.mount();
    const before=structuredClone(f.values.get('active'));
    await f.select(editor.tree);
    expect(f.objects.size).toBe(1);expect(f.values.get('active')).toEqual(before);expect(f.values.has('admin-browser:draft')).toBe(false);
    const mediaUrl=f.image(editor.tree);expect(mediaUrl).toContain('/media/products?ref=product-media');
    const read=await fetch(mediaUrl);expect(new Uint8Array(await read.arrayBuffer())).toEqual(bytes);expect(read.headers.get('content-type')).toBe('image/png');
    const head=await fetch(mediaUrl,{method:'HEAD'});expect(await head.text()).toBe('');expect(head.headers.get('etag')).toBe('review-etag');
    await f.save(editor.tree);
    expect(f.requests.filter(item=>item.path==='/api/admin-browser/draft'&&item.method==='PUT')).toHaveLength(1);
    const draft=await readV3FormalDraft({storeId:'MF01'});expect(draft).not.toBeNull();
    expect(readFormalProductMedia(draft!.snapshot,'p1').customerUrl).toBe(mediaUrl);
    const published=await publishV3FormalDraft({storeId:'MF01',canonical:f.canonical,draft:draft!});expect(published.state).toBe('PUBLISHED');
    f.reconstruct();const active=await (await fetch('/api/admin-browser/active?storeId=MF01')).json();
    expect(active.snapshot.catalog.products[0]).toMatchObject({id:'p1',productCode:'AUTO-1',basePrice:'12.00',description:'Original',imageRef:mediaUrl,rawProduct:{keep:true}});
    expect(active.snapshot.optionCenter).toEqual(f.snapshot.optionCenter);expect(active.snapshot.printRules).toEqual({keep:true});
    expect(f.values.has('admin-browser:draft')).toBe(false);
    await editor.unmount();const reopened=await f.mount(active);expect(f.image(reopened.tree)).toBe(mediaUrl);
    expect(new Uint8Array(await (await fetch(mediaUrl)).arrayBuffer())).toEqual(bytes);
  });

  it('retains the old image after storage failure and succeeds on an explicit same-file retry',async()=>{
    const f=await fixture(),editor=await f.mount();f.failNextUpload();
    await f.select(editor.tree);
    expect(f.requests.at(-1)?.status).toBe(502);expect(f.image(editor.tree)).toBe('https://example.test/original.png');
    expect(text(editor.tree.root)).toContain('原有圖片已保留');expect(f.objects.size).toBe(0);expect(f.values.has('admin-browser:draft')).toBe(false);
    await f.select(editor.tree);expect(f.requests.at(-1)?.status).toBe(201);expect(f.objects.size).toBe(1);
    await f.save(editor.tree);const draft=await readV3FormalDraft({storeId:'MF01'});
    expect(readFormalProductMedia(draft!.snapshot,'p1').customerUrl).toBe(f.image(editor.tree));
    expect(f.requests.filter(item=>item.path==='/api/admin/product-media')).toHaveLength(2);
  });

  it('shows the actual absent-storage response in the UI without changing product references',async()=>{
    const f=await fixture(false),editor=await f.mount();
    await f.select(editor.tree,'KEETA');
    expect(f.requests.at(-1)?.status).toBe(503);expect(text(editor.tree.root)).toContain('圖片服務尚未接通');
    expect(f.image(editor.tree)).toBe('https://example.test/original.png');expect(f.objects.size).toBe(0);expect(f.values.has('admin-browser:draft')).toBe(false);
    expect(text(editor.tree.root)).toContain('圖片會隨商品草稿保存');expect(text(editor.tree.root)).not.toContain('平台已更新');
  });

  it('discards a successful upload without saving or publishing its references',async()=>{
    const f=await fixture(),editor=await f.mount();await f.select(editor.tree);
    await act(async()=>editor.tree.root.findByType('footer').findAllByType('button')[0].props.onClick());
    const confirm=editor.tree.root.findAllByType('section').find((node:any)=>node.props.role==='alertdialog');
    await act(async()=>confirm.findAllByType('button')[1].props.onClick());
    expect(editor.onClose).toHaveBeenCalledOnce();expect(f.values.has('admin-browser:draft')).toBe(false);
    expect(f.values.get('active').snapshot.catalog.products[0].imageRef).toBe('https://example.test/original.png');
    expect(f.requests.some(item=>item.method==='PUT'||item.path==='/api/admin-browser/draft/publish')).toBe(false);
  });
});
