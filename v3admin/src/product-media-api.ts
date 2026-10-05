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
