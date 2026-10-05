/** Existing R2-shaped injection seam. No production bucket or binding is provisioned here. */
export interface ProductMediaStorage{
  put(key:string,bytes:ArrayBuffer,options:{httpMetadata:{contentType:string};customMetadata:Record<string,string>}):Promise<unknown>;
  get(key:string):Promise<{body:BodyInit;httpMetadata?:{contentType?:string};httpEtag?:string;customMetadata?:Record<string,string>}|null>;
}
export const PRODUCT_MEDIA_MAX_BYTES=8*1024*1024;
const TYPES=new Map([['image/jpeg','jpg'],['image/png','png'],['image/webp','webp'],['image/avif','avif']]);
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store'}});
const part=(value:string,max=96)=>value.length>0&&value.length<=max&&/^[A-Za-z0-9._:-]+$/.test(value);

export async function uploadProductMedia(request:Request,storage:ProductMediaStorage|undefined,identity:{storeId:string;productId:string;surface:string}){
  if(!storage)return json({code:'PRODUCT_MEDIA_STORAGE_UNBOUND'},503);
  const {storeId,productId,surface}=identity;
  if(!part(storeId,32)||!part(productId))return json({code:'PRODUCT_MEDIA_ID_INVALID'},400);
  if(surface!=='CUSTOMER'&&surface!=='KEETA')return json({code:'PRODUCT_MEDIA_SURFACE_INVALID'},400);
  const contentType=(request.headers.get('content-type')||'').toLowerCase().split(';')[0].trim();
  const ext=TYPES.get(contentType);
  if(!ext)return json({code:'PRODUCT_MEDIA_TYPE_INVALID'},415);
  if(Number(request.headers.get('content-length'))>PRODUCT_MEDIA_MAX_BYTES)return json({code:'PRODUCT_MEDIA_SIZE_INVALID'},413);
  const bytes=await request.arrayBuffer();
  if(bytes.byteLength===0||bytes.byteLength>PRODUCT_MEDIA_MAX_BYTES)return json({code:'PRODUCT_MEDIA_SIZE_INVALID'},413);
  const digest=await crypto.subtle.digest('SHA-256',bytes);
  const sha256=[...new Uint8Array(digest)].map(value=>value.toString(16).padStart(2,'0')).join('');
  const objectKey=`product-media/${storeId}/${productId}/${surface.toLowerCase()}/${sha256}.${ext}`;
  const uploadedAt=new Date().toISOString();
  try{await storage.put(objectKey,bytes,{httpMetadata:{contentType},customMetadata:{storeId,productId,surface,sha256,kind:'PRODUCT_MEDIA',uploadedAt}});}
  catch{return json({code:'PRODUCT_MEDIA_UPLOAD_FAILED'},502);}
  const url=new URL('/media/products',request.url);
  url.searchParams.set('ref',objectKey);
  return json({state:'UPLOADED',storage:'R2',objectKey,mediaUrl:url.toString(),sha256,surface,uploadedAt},201);
}

export async function readProductMedia(request:Request,storage:ProductMediaStorage|undefined){
  if(!storage)return json({code:'PRODUCT_MEDIA_STORAGE_UNBOUND'},503);
  const ref=new URL(request.url).searchParams.get('ref')||'';
  if(!ref.startsWith('product-media/'))return json({code:'PRODUCT_MEDIA_REF_INVALID'},400);
  const object=await storage.get(ref);
  if(!object||object.customMetadata?.kind!=='PRODUCT_MEDIA')return json({code:'PRODUCT_MEDIA_NOT_FOUND'},404);
  const headers=new Headers({'content-type':object.httpMetadata?.contentType||'application/octet-stream','cache-control':'public, max-age=31536000, immutable'});
  if(object.httpEtag)headers.set('etag',object.httpEtag);
  return new Response(request.method==='HEAD'?null:object.body,{headers});
}
