import {projectPublishedMfpCatalog,type MfpPublishedAdminCatalog} from './admin-catalog-adapter.ts';

export interface MfpCatalogReadSnapshot{
  readonly catalog:MfpPublishedAdminCatalog|null;
  readonly reading:boolean;
  readonly lastError:string|null;
}
export interface MfpCatalogReadBinding{
  readCatalog():Promise<MfpPublishedAdminCatalog>;
  getSnapshot():MfpCatalogReadSnapshot;
  subscribe(listener:()=>void):()=>void;
}

/** Read-only configuration binding. No timers, transaction authority or new persistence. */
export function createMfpCatalogReadBinding(input:{storeId:string;readPublished:()=>Promise<unknown>}):MfpCatalogReadBinding{
  let snapshot:MfpCatalogReadSnapshot=Object.freeze({catalog:null,reading:false,lastError:null});
  let active:Promise<MfpPublishedAdminCatalog>|null=null;
  const listeners=new Set<()=>void>();
  const update=(patch:Partial<MfpCatalogReadSnapshot>)=>{
    snapshot=Object.freeze({...snapshot,...patch});listeners.forEach(listener=>listener());
  };
  return Object.freeze({
    getSnapshot:()=>snapshot,
    subscribe(listener:()=>void){listeners.add(listener);return()=>{listeners.delete(listener);};},
    readCatalog(){
      if(active)return active;
      let resolve!:(catalog:MfpPublishedAdminCatalog)=>void;
      let reject!:(reason:unknown)=>void;
      const pending=new Promise<MfpPublishedAdminCatalog>((onResolve,onReject)=>{resolve=onResolve;reject=onReject;});
      active=pending;
      update({reading:true,lastError:null});
      const reading=(async()=>{
        try{
          const candidate=await projectPublishedMfpCatalog(await input.readPublished(),input.storeId);
          const previous=snapshot.catalog;
          if(previous){
            const before=Date.parse(previous.source.publishedAt),after=Date.parse(candidate.source.publishedAt);
            if(after<before)throw new Error('MFP_ADMIN_CATALOG_PUBLICATION_STALE');
            if(after===before&&candidate.source.sourceFingerprint!==previous.source.sourceFingerprint)throw new Error('MFP_ADMIN_CATALOG_PUBLICATION_CONFLICT');
          }
          update({catalog:candidate,lastError:null});return candidate;
        }catch(error){
          update({lastError:error instanceof Error?error.message:'MFP_ADMIN_CATALOG_READ_FAILED'});throw error;
        }finally{update({reading:false});}
      })();
      void reading.then(catalog=>{active=null;resolve(catalog);},error=>{active=null;reject(error);});
      return pending;
    },
  });
}

/** Reuses the existing Admin published-read route; admission headers belong to its caller. */
export function createMfpPublishedCatalogHttpReader(input:{
  storeId:string;
  apiBase?:string;
  readHeaders:()=>HeadersInit;
  fetcher?:typeof fetch;
}):()=>Promise<unknown>{
  const endpoint=(input.apiBase??'').replace(/\/$/,'')+'/api/admin-browser/active?storeId='+encodeURIComponent(input.storeId);
  const fetcher=input.fetcher??fetch;
  return async()=>{
    const headers=new Headers(input.readHeaders());headers.set('accept','application/json');
    const response=await fetcher(endpoint,{method:'GET',cache:'no-store',credentials:'include',headers});
    const body:unknown=await response.json();
    if(!response.ok){
      const row=body&&typeof body==='object'&&!Array.isArray(body)?body as Record<string,unknown>:{};
      throw new Error(typeof row.message==='string'?row.message:typeof row.code==='string'?row.code:'MFP_ADMIN_CATALOG_HTTP_'+response.status);
    }
    return body;
  };
}
