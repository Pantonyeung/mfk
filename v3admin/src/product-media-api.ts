import {fetchWithV3AdminSessionReadback} from './auth.ts';
export type ProductMediaSurface='CUSTOMER'|'KEETA';

export interface ProductMediaUploadResult{
  state:'UPLOADED';
  storage:'R2';
  objectKey:string;
  mediaUrl:string;
  sha256:string;
  surface:ProductMediaSurface;
  uploadedAt:string;
}

export function productMediaPreviewEnabled(){
  return false;
}

export async function uploadFormalProductMedia(input:{storeId:string;productId:string;surface:ProductMediaSurface;file:File}):Promise<ProductMediaUploadResult>{
  const base=(import.meta.env.VITE_MFK_ADMIN_API_BASE as string|undefined)?.replace(/\/$/,'')??'';
  const query=new URLSearchParams({storeId:input.storeId,productId:input.productId,surface:input.surface});
  const response=await fetchWithV3AdminSessionReadback(base+'/api/admin/product-media?'+query,{
    method:'POST',headers:{'content-type':input.file.type},body:input.file,
  });
  const body=await response.json().catch(()=>({})) as Partial<ProductMediaUploadResult>&{code?:string};
  if(!response.ok)throw new Error(body.code||'PRODUCT_MEDIA_UPLOAD_FAILED');
  if(body.state!=='UPLOADED'||body.storage!=='R2'||!body.objectKey||!body.mediaUrl||!body.sha256||body.surface!==input.surface)throw new Error('PRODUCT_MEDIA_UPLOAD_INVALID');
  return body as ProductMediaUploadResult;
}

export async function uploadPreviewProductMedia(input:{
  productId:string;
  surface:ProductMediaSurface;
  file:File;
  storeId?:string;
}):Promise<ProductMediaUploadResult>{
  void input;
  throw new Error('PRODUCT_MEDIA_NOT_BOUND_IN_C50_INTEGRATION');
}

export const PRODUCT_MEDIA_STORAGE_POLICY=Object.freeze({
  binaryStore:'R2_ONLY',
  previewBucket:null,
  surfaces:Object.freeze(['CUSTOMER','KEETA'] as const),
  externalUrlAuthority:false,
  browserDirectR2Credentials:false,
  maxBytes:8*1024*1024,
  phase:'NOT_BOUND_IN_C50_INTEGRATION' as const,
  previewUploadEnabled:productMediaPreviewEnabled(),
});
