import {useEffect,useRef,useState} from 'react';
import {uploadFormalProductMedia,type ProductMediaSurface,type ProductMediaUploadResult} from './product-media-api.ts';
import {StatusBadge} from './ui.tsx';

export function FormalProductMediaField({storeId,productId,surface,value,disabled,onUploaded,onBusyChange}:{
  storeId:string;productId:string;surface:ProductMediaSurface;value:string;disabled:boolean;
  onUploaded:(result:ProductMediaUploadResult)=>void;onBusyChange:(busy:boolean)=>void;
}){
  const [uploading,setUploading]=useState(false),[error,setError]=useState('');
  const mounted=useRef(false),inFlight=useRef(false);
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
  const label=surface==='CUSTOMER'?'自家／Customer 顯示圖':'Keeta 平台圖';
  const upload=async(file:File)=>{
    if(disabled||inFlight.current)return;
    inFlight.current=true;setUploading(true);setError('');onBusyChange(true);
    try{
      const result=await uploadFormalProductMedia({storeId,productId,surface,file});
      if(mounted.current)onUploaded(result);
    }catch(err){if(mounted.current)setError(err instanceof Error&&err.message==='PRODUCT_MEDIA_STORAGE_UNBOUND'?'圖片服務尚未接通，請稍後再試。':'圖片上載失敗，原有圖片已保留。請重試。');}
    finally{inFlight.current=false;if(mounted.current){setUploading(false);onBusyChange(false);}}
  };
  return <section className='v3-r2-media-field'>
    <header><div><strong>{label}</strong><small>上載後按儲存，圖片會隨商品草稿保存。</small></div><StatusBadge tone={value?'good':'neutral'}>{value?'已設定圖片':'未設定'}</StatusBadge></header>
    <div className='v3-r2-media-body'>
      <div className='v3-r2-media-preview'>{value?<img src={value} alt={label}/>:<span>尚無圖片</span>}</div>
      <div className='v3-r2-media-actions'><label className={'v3-r2-upload-button'+(disabled?' is-disabled':'')}><span>{uploading?'上載中…':value?'更換圖片':'上載圖片'}</span><input aria-label={label} type='file' accept='image/jpeg,image/png,image/webp,image/avif' disabled={disabled||uploading} onChange={event=>{const file=event.currentTarget.files?.[0];event.currentTarget.value='';if(file)void upload(file);}}/></label>
        {error?<div className='v3-error' role='alert'>{error}</div>:null}
      </div>
    </div>
  </section>;
}
