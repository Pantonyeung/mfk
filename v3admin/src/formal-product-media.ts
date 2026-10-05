import type {ProductMediaSurface,ProductMediaUploadResult} from './product-media-api.ts';
const row=(value:unknown):Record<string,unknown>=>value&&typeof value==='object'&&!Array.isArray(value)?value as Record<string,unknown>:{};
const products=(snapshot:Record<string,unknown>)=>Array.isArray(row(snapshot.catalog).products)?row(snapshot.catalog).products as unknown[]:[];
const text=(value:unknown)=>typeof value==='string'?value:'';
export type FormalProductUploads=Partial<Record<ProductMediaSurface,ProductMediaUploadResult>>;

export function readFormalProductMedia(snapshot:Record<string,unknown>,productId:string){
  const product=row(products(snapshot).find(value=>row(value).id===productId));
  const media=row(row(snapshot.productMedia)[productId]);
  return {customerUrl:text(media.publicUrl)||text(media.canonicalImageRef)||text(media.customerImageUrl)||text(product.imageRef),keetaUrl:text(media.keetaImageUrl)};
}
export function formalProductMediaBaseline(snapshot:Record<string,unknown>,productId:string){
  return JSON.stringify(row(snapshot.productMedia)[productId]??null);
}
/** Apply uploaded references in the existing draft mutation; untouched historical facts stay raw. */
export function applyFormalProductMedia(snapshot:Record<string,unknown>,productId:string,uploads:FormalProductUploads,expectedBaseline:string){
  if(!uploads.CUSTOMER&&!uploads.KEETA)return snapshot;
  const sourceMedia=snapshot.productMedia;
  if(Object.hasOwn(snapshot,'productMedia')&&(!sourceMedia||typeof sourceMedia!=='object'||Array.isArray(sourceMedia)))throw new Error('FORMAL_PRODUCT_MEDIA_SOURCE_INVALID');
  const sourceEntry=row(sourceMedia)[productId];
  if(sourceEntry!==undefined&&(!sourceEntry||typeof sourceEntry!=='object'||Array.isArray(sourceEntry)))throw new Error('FORMAL_PRODUCT_MEDIA_SOURCE_INVALID');
  if(formalProductMediaBaseline(snapshot,productId)!==expectedBaseline)throw new Error('FORMAL_PRODUCT_MEDIA_STALE');
  const catalog=row(snapshot.catalog),beforeProducts=products(snapshot);
  if(!beforeProducts.some(value=>row(value).id===productId))throw new Error('FORMAL_PRODUCT_NOT_FOUND');
  const beforeMedia=row(snapshot.productMedia),media={...row(beforeMedia[productId])};
  let nextProducts=beforeProducts;
  if(uploads.CUSTOMER){
    const result=uploads.CUSTOMER;
    media.publicUrl=result.mediaUrl;media.canonicalImageRef=result.mediaUrl;media.r2ObjectKey=result.objectKey;
    if(Object.hasOwn(media,'customerImageUrl'))media.customerImageUrl=result.mediaUrl;
    nextProducts=beforeProducts.map(value=>row(value).id===productId?{...row(value),imageRef:result.mediaUrl}:value);
  }
  if(uploads.KEETA)media.keetaImageUrl=uploads.KEETA.mediaUrl;
  return {...snapshot,catalog:{...catalog,products:nextProducts},productMedia:{...beforeMedia,[productId]:media}};
}
