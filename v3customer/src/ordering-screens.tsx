import {Fragment,useEffect,useMemo,useRef,useState} from 'react';
import {CUSTOMER_V3_ASSETS as A} from './assets';
import {CUSTOMER_ACCEPTANCE} from './acceptance-capabilities';
import {
  DEFAULT_PAYMENT_METHOD_ID,
  PREVIEW_COUPON,
  PREVIEW_CUSTOMER_PHONE,
  PREVIEW_MENU_CATEGORIES,
  PREVIEW_PAYMENT_METHODS,
  PREVIEW_PRODUCTS,
  jarItemCount,
  jarItemsTotal,
  jarTotal,
  memoryJarLevel,
  previewPaymentMethod
} from './preview-data';
import type {JarItem,PaymentMethodId,PreviewProduct} from './preview-data';
import type {CustomerMenuSnapshot,CustomerProduct,CustomerSelectionState,CustomerComboSelectionState} from './customer-model';
import {publishedCartLine,publishedMoney,quotePublishedCart,publishedCartRepairs} from './customer-model';
import {toggleCustomerSelection,toggleCustomerComboSelection,configuredCustomerSelections,validateCustomerSelections,type CustomerComboDraftSelection} from '../../v2customer/src/selection';
import {customerChildOptionState,customerChildOptionIsSingle,toggleCustomerChildOption,clearCustomerChildOptionGroup} from './customer-child-options';
import type {CustomerConsumerController,CustomerConsumerState} from './customer-controller';
import type {CustomerCartLine} from '../../v2customer/src/product-types';

const BackTitle=({title,onBack,eyebrow}:Readonly<{title:string;onBack:()=>void;eyebrow?:string}>)=><div className="screen-title">
  <button type="button" onClick={onBack} aria-label="返回">‹</button>
  <span>{eyebrow&&<small>{eyebrow}</small>}<h1>{title}</h1></span>
</div>;

const Money=({value}:Readonly<{value:number}>)=><b className="money">${value}</b>;

// These screens use the accepted V3 layout, with the existing published consumer facts.
export function PublishedMenuScreen({menu,onOpenProduct,onBack}:{menu:CustomerMenuSnapshot;onOpenProduct:(id:string)=>void;onBack:()=>void}){
  const [category,setCategory]=useState<string|null>(null);
  const products=menu.products.filter(product=>category===null||product.categoryId===category);
  return <section className="app-screen menu-screen" aria-labelledby="menu-title">
    <BackTitle title="菜單" onBack={onBack}/>
    <div className="collection-hero"><div><small>美味日常</small><h2 id="menu-title">今天想吃哪一款？</h2><p>選擇餐點，加入記憶罐。</p></div><img src={A.maleHeroR2} alt=""/></div>
    <div className="menu-categories chip-row" role="group" aria-label="餐點分類">
      {[{categoryId:null,name:'全部'},...menu.categories].map(item=><button type="button" key={item.categoryId??'all'} aria-pressed={category===item.categoryId} className={category===item.categoryId?'selected':''} onClick={()=>setCategory(item.categoryId)}>{item.name}</button>)}
    </div>
    <div className="product-list">{products.map((product,index)=><button className="product-card" type="button" key={product.productId} disabled={!product.available} onClick={()=>onOpenProduct(product.productId)}>
      {product.imageUrl&&<img src={product.imageUrl} alt={product.imageAlt??''} loading={index===0?'eager':'lazy'}/>}
      <span><small>{product.badge}</small><strong>{product.name}</strong><em>{product.description}</em><span><b className="money">{product.displayPriceLabel??publishedMoney(product.publishedUnitPriceMinor)}</b><i>{product.available?'':'暫時未能供應'}</i></span></span><b aria-hidden="true">＋</b>
    </button>)}</div>
    {!products.length&&<div className="empty-state" role="status"><h2>暫時沒有餐點資料</h2></div>}
  </section>;
}

function PublishedChildOptions({product,selection,label,onToggle,onClear}:{product:CustomerProduct;selection:CustomerComboDraftSelection;label:string;onToggle:(groupId:string,optionId:string)=>void;onClear:(groupId:string)=>void}){
  const options=customerChildOptionState(product,selection);
  const validation=validateCustomerSelections(product,options);
  if(!product.optionGroups.length)return null;
  return <div className="taste-options" role="region" aria-label={`加配選項：${label}`} data-customer-child-options>
    <h3>加配：{label}</h3>
    {product.optionGroups.map(group=>{
      const selected=options[group.optionGroupId]??[];
      const single=customerChildOptionIsSingle(group);
      const max=single?Math.min(1,group.maxSelections):group.maxSelections;
      return <div key={group.optionGroupId}>
        <h3>{group.name}（{Math.max(group.required?1:0,group.minSelections)}–{max} 項）</h3>
        <div className="option-stack" role={single?'radiogroup':'group'} aria-label={group.name}>{group.options.map(option=>{
          const checked=selected.includes(option.optionId);
          const full=!checked&&(max===0||(!single&&selected.length>=max));
          return <button type="button" key={option.optionId} role={single?'radio':'checkbox'} aria-checked={checked} disabled={!option.available||full} className={checked?'selected add-on-row':'add-on-row'} onClick={()=>onToggle(group.optionGroupId,option.optionId)}><i aria-hidden="true"/><strong>{option.name}</strong><b>{publishedMoney(option.publishedAdjustmentMinor)}</b></button>;
        })}</div>
        <button type="button" className="wide-secondary" aria-label={`清除${group.name}選擇`} disabled={!selected.length} onClick={()=>onClear(group.optionGroupId)}>清除選擇</button>
      </div>;
    })}
    {!validation.ok&&<p role="status">{validation.issues.join('；')}</p>}
  </div>;
}

export function PublishedProductScreen({product,menu,onBack,onAdd}:{product:CustomerProduct;menu:CustomerMenuSnapshot;onBack:()=>void;onAdd:(line:CustomerCartLine,origin:{left:number;top:number;width:number;height:number})=>void}){
  const [options,setOptions]=useState<CustomerSelectionState>(()=>configuredCustomerSelections(product));
  const [comboSelections,setComboSelections]=useState<CustomerComboSelectionState>([]);
  const [withCombo,setWithCombo]=useState(false);
  const [variationId,setVariationId]=useState<string>();
  const [quantity,setQuantity]=useState(1);
  const [note,setNote]=useState('');
  const heroRef=useRef<HTMLDivElement>(null);
  const combo=menu.combos?.find(row=>row.comboId===product.comboId);
  const line=useMemo(()=>publishedCartLine(product,menu,options,comboSelections,withCombo,quantity,note,variationId),[product,menu,options,comboSelections,withCombo,quantity,note,variationId]);
  useEffect(()=>{
    const hero=heroRef.current;if(!hero)return;
    let frame=0;
    const update=()=>{frame=0;const progress=Math.min(Math.max((window.scrollY-40)/220,0),1);hero.style.setProperty('--product-hero-height',`${Math.round(270-progress*142)}px`);hero.style.setProperty('--product-hero-scale',(1-progress*.08).toFixed(3));};
    const scroll=()=>{if(!frame)frame=requestAnimationFrame(update);};
    update();window.addEventListener('scroll',scroll,{passive:true});
    return()=>{window.removeEventListener('scroll',scroll);cancelAnimationFrame(frame);};
  },[product.productId]);
  return <section className="app-screen product-screen product-single-page" aria-labelledby="product-title">
    <BackTitle title="餐點詳情" onBack={onBack}/>
    <div className="product-hero" ref={heroRef}>{product.imageUrl&&<img src={product.imageUrl} alt={product.imageAlt??''}/>}</div>
    <div className="product-copy"><small>{product.badge}</small><h2 id="product-title">{product.name}</h2><p>{product.description}</p><b className="money">{product.displayPriceLabel??publishedMoney(product.publishedUnitPriceMinor)}</b></div>
    {product.variations?.length?<div className="option-section"><div className="option-heading"><span>1</span><h2>選擇規格</h2></div><div className="option-stack" role="radiogroup" aria-label="規格">{product.variations.map(row=><button key={row.variationId} type="button" role="radio" aria-checked={variationId===row.variationId} disabled={!row.available} className={variationId===row.variationId?'selected':''} onClick={()=>setVariationId(row.variationId)}>{row.name}</button>)}</div></div>:null}
    {combo&&<div className="option-section"><div className="option-heading"><span>1</span><h2>選擇組合</h2></div><div className="option-stack" role="radiogroup" aria-label="組合"><button type="button" role="radio" aria-checked={!withCombo} className={!withCombo?'selected':''} onClick={()=>setWithCombo(false)}>單點</button><button type="button" role="radio" aria-checked={withCombo} className={withCombo?'selected':''} onClick={()=>setWithCombo(true)}>{combo.name}<b>{publishedMoney(combo.publishedBasePriceMinor)}</b></button></div>
      {withCombo&&combo.addonPoolIds.map(poolId=>{const pool=menu.comboPools?.find(row=>row.poolId===poolId);return pool?<div key={poolId}>{pool.groups.map(group=><div key={group.groupId}><h3>{group.name}</h3><div className="option-stack" role="group" aria-label={group.name}>{group.subPools.flatMap(subPool=>subPool.choices.map(choice=>{
        const selection=comboSelections.find(row=>row.poolId===poolId&&row.groupId===group.groupId&&row.subPoolId===subPool.subPoolId&&row.choiceId===choice.choiceId);
        const checked=Boolean(selection);
        const child=choice.choiceType==='PRODUCT'?menu.products.find(row=>row.productId===choice.productId):undefined;
        return <Fragment key={`${subPool.subPoolId}:${choice.choiceId}`}><button type="button" role="checkbox" aria-checked={checked} disabled={!choice.available} className={checked?'selected':''} onClick={()=>setComboSelections(current=>toggleCustomerComboSelection(current,pool,group,subPool.subPoolId,choice.choiceId))}><i/><strong>{choice.label}</strong><b>{publishedMoney(subPool.publishedAdjustmentMinor+choice.publishedAdjustmentMinor)}</b></button>
          {selection&&choice.choiceType==='PRODUCT'&&(child?.available?<PublishedChildOptions product={child} selection={selection} label={`${pool.name} / ${group.name} / ${choice.label}`} onToggle={(groupId,optionId)=>setComboSelections(current=>toggleCustomerChildOption(current,child,selection,groupId,optionId))} onClear={groupId=>setComboSelections(current=>clearCustomerChildOptionGroup(current,child,selection,groupId))}/>:<p role="status">加配餐點資料待同步或暫停供應，請重新選擇。</p>)}
        </Fragment>;
      }))}</div></div>)}</div>:<p key={poolId}>組合資料待同步</p>;})}
    </div>}
    {product.optionGroups.length>0&&<div className="option-section taste-options" role="region" aria-label={`${withCombo?'主餐':'餐點'}：${product.name}`}><div className="option-heading"><span>2</span><h2>{withCombo?'主餐口味與加配':'口味與加配'}</h2></div>{product.optionGroups.map(group=><div key={group.optionGroupId}><h3>{group.name}（{Math.max(group.required?1:0,group.minSelections)}–{group.maxSelections} 項）</h3><div className="option-stack" role="group" aria-label={group.name}>{group.options.map(option=>{
      const checked=options[group.optionGroupId]?.includes(option.optionId)??false;
      const single=customerChildOptionIsSingle(group);
      return <button type="button" key={option.optionId} role={single?'radio':'checkbox'} aria-checked={checked} disabled={!option.available} className={checked?'selected add-on-row':'add-on-row'} onClick={()=>setOptions(current=>toggleCustomerSelection(current,single?{...group,maxSelections:Math.min(1,group.maxSelections)}:group,option.optionId))}><i/><strong>{option.name}</strong><b>{publishedMoney(option.publishedAdjustmentMinor)}</b></button>;
    })}</div></div>)}</div>}
    <div className="option-section finishing-section"><div className="option-heading"><span>3</span><h2>數量與備註</h2></div><div className="quantity-row"><strong>數量</strong><span><button type="button" aria-label="減少數量" onClick={()=>setQuantity(value=>Math.max(1,value-1))}>−</button><b>{quantity}</b><button type="button" aria-label="增加數量" onClick={()=>setQuantity(value=>value+1)}>＋</button></span></div><label className="note-field">特別備註<textarea value={note} onChange={event=>setNote(event.target.value)} rows={3}/></label></div>
    {!line&&<p role="status">請完成必選項目；缺少價格或配置資料時，暫時未能加入。</p>}
    <div className="sticky-action"><span><small>已發布資料試算</small><b>{publishedMoney(line?line.publishedUnitPriceMinor!*line.quantity:null)}</b></span><button type="button" disabled={!line} onClick={event=>{if(!line)return;const rect=heroRef.current?.getBoundingClientRect()??event.currentTarget.getBoundingClientRect();onAdd(line,rect);}}>加入記憶罐</button></div>
  </section>;
}

export function PublishedJarScreen({state,controller,onBack,onBrowse,onCheckout}:{state:CustomerConsumerState;controller:CustomerConsumerController;onBack:()=>void;onBrowse:()=>void;onCheckout:()=>void}){
  const items=state.workspace.cart;
  const count=items.reduce((sum,row)=>sum+row.quantity,0);
  const level=memoryJarLevel(count);
  const quote=quotePublishedCart(items,state.snapshot?.menu);
  const repairs=publishedCartRepairs(items,state.snapshot?.menu);
  return <section className="app-screen jar-screen"><BackTitle title="記憶罐" onBack={onBack}/><div className={`jar-heading ${level}`}><img src={level==='full'?A.memoryJarFull:level==='partial'?A.memoryJarPartial:A.memoryJarEmpty} alt=""/><div><h2>記憶罐</h2><p>共有 {count} 件餐點</p></div></div>
    <div className="jar-list">{items.map(line=><article className="jar-item" key={line.lineId}>{state.snapshot?.menu?.products.find(row=>row.productId===line.productId)?.imageUrl&&<img src={state.snapshot.menu.products.find(row=>row.productId===line.productId)!.imageUrl} alt=""/>}<div><h3>{line.productName}</h3><p>{[line.selectedVariationName,line.combo?.comboName,...line.selections.map(row=>row.optionName),...(line.combo?.selections.map(row=>row.choiceLabel)??[])].filter(Boolean).join('・')}</p><small>{line.note}</small><b>{publishedMoney(line.publishedUnitPriceMinor===undefined?undefined:line.publishedUnitPriceMinor*line.quantity)}</b></div><button className="jar-remove" type="button" disabled={state.busy} onClick={()=>controller.removeLine(line.lineId)}>移除</button><div className="mini-stepper"><button type="button" disabled={state.busy} aria-label={`減少${line.productName}數量`} onClick={()=>controller.quantity(line.lineId,Math.max(1,line.quantity-1))}>−</button><b>{line.quantity}</b><button type="button" disabled={state.busy} aria-label={`增加${line.productName}數量`} onClick={()=>controller.quantity(line.lineId,line.quantity+1)}>＋</button></div></article>)}</div>
    {repairs.map(row=><p role="status" key={row.lineId}>{row.title}：{row.detail}</p>)}<button className="jar-add-more" type="button" onClick={onBrowse}>繼續揀餐</button>
    {items.length>0&&<div className="sticky-action"><span><small>已發布資料試算</small><b>{publishedMoney(quote?.totalMinor)}</b></span><button type="button" disabled={state.busy||!quote||quote.freshness!=='CURRENT'||repairs.length>0} onClick={onCheckout}>一次過結帳</button></div>}
  </section>;
}

export function PublishedCheckoutScreen({state,controller,onBack,onViewOrders}:{state:CustomerConsumerState;controller:CustomerConsumerController;onBack:()=>void;onViewOrders:()=>void}){
  const [step,setStep]=useState(state.intent&&state.intent.state!=='DRAFT'?2:0);
  const [error,setError]=useState('');
  const [uploading,setUploading]=useState(false);
  const {checkout,cart}=state.workspace;
  const quote=quotePublishedCart(cart,state.snapshot?.menu);
  const channels=state.snapshot?.paymentChannels??[];
  const next=()=>{
    if(step===0&&(!checkout.name.trim()||checkout.phone.replace(/\D/g,'').length<8)){setError('請填寫稱呼及有效電話號碼。');return;}
    if(step===1&&checkout.paymentMethod==='ELECTRONIC'&&checkout.paymentEvidence?.state!=='UPLOADED'){setError('請先上載付款憑證。');return;}
    setError('');setStep(value=>Math.min(2,value+1));
  };
  const hasReceipt=state.intent?.state==='DELIVERED';
  const awaiting=state.intent?.state==='PENDING'||state.intent?.state==='UNKNOWN';
  return <section className="app-screen checkout-screen"><BackTitle title={['取餐資料','付款方式','確認內容'][step]} onBack={()=>step?setStep(value=>value-1):onBack()}/><div className="progress-steps"><i className="done">1</i><span/><i className={step>=1?'done':''}>2</i><span/><i className={step>=2?'done':''}>3</i></div>
    {step===0&&<div className="checkout-stack"><label>稱呼<input value={checkout.name} disabled={state.busy} onChange={event=>controller.checkout({...checkout,name:event.target.value})} autoComplete="name"/></label><label>電話<input value={checkout.phone} disabled={state.busy} onChange={event=>controller.checkout({...checkout,phone:event.target.value})} inputMode="tel" autoComplete="tel"/></label><div className="pickup-card"><h2>{state.snapshot?.store?.storeName}</h2><p>{state.snapshot?.store?.etaLabel}</p></div></div>}
    {step===1&&<div className="checkout-stack payment-stack"><div className="payment-method-options" role="radiogroup" aria-label="可用付款方式"><button type="button" role="radio" disabled={state.busy} aria-checked={checkout.paymentMethod==='PAY_AT_STORE'} onClick={()=>controller.checkout({...checkout,paymentMethod:'PAY_AT_STORE',paymentChannelId:undefined,paymentChannelLabel:undefined,paymentEvidence:undefined})}>到店付款</button>{channels.map(channel=><button key={channel.channelId} type="button" role="radio" disabled={state.busy||!channel.qrImageUrl} aria-checked={checkout.paymentMethod==='ELECTRONIC'&&checkout.paymentChannelId===channel.channelId} onClick={()=>controller.checkout({...checkout,paymentMethod:'ELECTRONIC',paymentChannelId:channel.channelId,paymentChannelLabel:channel.label,paymentEvidence:undefined})}>{channel.label}</button>)}</div>
      {checkout.paymentMethod==='ELECTRONIC'&&<div className="qr-preview">{channels.find(row=>row.channelId===checkout.paymentChannelId)?.qrImageUrl&&<img src={channels.find(row=>row.channelId===checkout.paymentChannelId)!.qrImageUrl} alt="門店發布的付款 QR"/>}<p>付款截圖只作憑證，仍需門店核對。</p><label htmlFor="published-payment-proof">上載付款憑證<input id="published-payment-proof" type="file" accept="image/*" disabled={state.busy||uploading||state.connection!=='READY'} onChange={async event=>{const file=event.target.files?.[0];if(!file)return;setUploading(true);try{await controller.uploadEvidence(file);setError('');}catch(cause){setError(cause instanceof Error?cause.message:'未能上載憑證，請重試。');}finally{setUploading(false);}}}/></label>{checkout.paymentEvidence?.state==='UPLOADED'&&<p>憑證已上載，等待門店核對。</p>}</div>}
    </div>}
    {step===2&&<div className="checkout-stack"><div className="summary-card"><h2>餐點內容</h2>{cart.map(line=><p key={line.lineId}>{line.productName} × {line.quantity}</p>)}<span>稱呼／電話</span><b>{checkout.name}／{checkout.phone}</b><span>已發布資料試算</span><b>{publishedMoney(quote?.totalMinor)}</b></div>{state.intent&&<div className="status-note" role="status"><b>{hasReceipt?'門店已回覆原本提交':awaiting?'正在等待原本提交的結果':state.intent.lastMessage}</b><span>{state.intent.canonicalDisplay}</span></div>}{state.message&&<p role="status">{state.message}</p>}{hasReceipt?<button className="wide-secondary" type="button" onClick={onViewOrders}>查看訂單</button>:awaiting?<button className="refresh-status" type="button" disabled={state.busy} onClick={()=>void controller.readback()}>查詢原本提交</button>:null}</div>}
    {hasReceipt&&state.result?.state==='CONFIRMED'&&<div className="status-note" role="status"><b>門店回覆金額</b><span>{publishedMoney(state.result.totalMinor)}</span></div>}
    {error&&<p className="form-error" role="alert">{error}</p>}
    {!hasReceipt&&!awaiting&&<div className="sticky-action"><span><small>已發布資料試算</small><b>{publishedMoney(quote?.totalMinor)}</b></span><button type="button" disabled={state.busy||uploading||state.connection!=='READY'||(step===2&&!state.snapshot?.store?.channelAvailable)} onClick={()=>step===2?void controller.submit():next()}>{state.busy?'正在提交…':step===2?'確認提交':'下一步'}</button></div>}
  </section>;
}

export function MenuScreen({onOpenProduct,onBack}:Readonly<{
  onOpenProduct:(id:string)=>void;
  onBack:()=>void;
}>){
  const [category,setCategory]=useState('all');
  const visibleProducts=category==='all'?PREVIEW_PRODUCTS:PREVIEW_PRODUCTS.filter(product=>product.categoryIds.includes(category));
  return <section className="app-screen menu-screen" aria-labelledby="menu-title">
    <BackTitle title="菜單" onBack={onBack}/>
    <div className="collection-hero">
      <div><small>今日手作</small><h2 id="menu-title">今日想食邊一款？</h2><p>按分類慢慢揀，加入後會留返喺菜單。</p></div>
      <img src={A.maleHeroR2} alt=""/>
    </div>
    <div className="menu-categories chip-row" role="group" aria-label="餐點分類">
      {PREVIEW_MENU_CATEGORIES.map(item=><button type="button" aria-pressed={category===item.id} className={category===item.id?'selected':''} key={item.id} onClick={()=>setCategory(item.id)}>{item.label}</button>)}
    </div>
    <div className="product-list">
      {visibleProducts.map((product,index)=><button className={product.id===PREVIEW_PRODUCTS[0].id?'product-card featured-product':'product-card'} type="button" key={product.id} onClick={()=>onOpenProduct(product.id)}>
        <img src={product.image} alt="" loading={index===0?'eager':'lazy'} decoding="async"/>
        <span><small>{product.id===PREVIEW_PRODUCTS[0].id?'主廚推薦':product.categoryIds.includes('sets')?'期間限定':'手作輕食'}</small><strong>{product.name}</strong><em>{product.description}</em><span><Money value={product.price}/><i>約 {product.pickupMinutes} 分鐘可取</i></span></span>
        <b aria-hidden="true">›</b>
      </button>)}
    </div>
  </section>;
}

export function ProductScreen({product,onBack,onAdd}:Readonly<{
  product:PreviewProduct;
  onBack:()=>void;
  onAdd:(item:JarItem,origin:Readonly<{left:number;top:number;width:number;height:number}>)=>void;
}>){
  const [combo,setCombo]=useState<JarItem['combo']>('單點');
  const [options,setOptions]=useState<string[]>(['原味']);
  const [quantity,setQuantity]=useState(1);
  const [note,setNote]=useState('');
  const heroRef=useRef<HTMLDivElement>(null);
  const deltas:Record<JarItem['combo'],number>={'單點':0,'配飲品':40,'配小食＋飲品':80};
  const toggleOption=(value:string)=>setOptions(current=>current.includes(value)?current.filter(item=>item!==value):[...current,value]);
  const total=(product.price+deltas[combo]+(options.includes('加蛋')?15:0)+(options.includes('加芝士')?20:0))*quantity;

  useEffect(()=>{
    const hero=heroRef.current;
    if(!hero)return;
    let frame=0;
    const update=()=>{
      frame=0;
      const progress=Math.min(Math.max((window.scrollY-40)/220,0),1);
      hero.style.setProperty('--product-hero-height',`${Math.round(270-progress*142)}px`);
      hero.style.setProperty('--product-hero-scale',(1-progress*.08).toFixed(3));
    };
    const onScroll=()=>{if(!frame)frame=window.requestAnimationFrame(update);};
    update();
    window.addEventListener('scroll',onScroll,{passive:true});
    return ()=>{
      window.removeEventListener('scroll',onScroll);
      if(frame)window.cancelAnimationFrame(frame);
    };
  },[product.id]);

  return <section className="app-screen product-screen product-single-page" aria-labelledby="product-title">
    <BackTitle title="餐點詳情" onBack={onBack}/>
    <div ref={heroRef} className="product-hero"><img src={product.image} alt=""/><button type="button" aria-label="收藏餐點">♡</button></div>
    <div className="product-copy"><small>手作推介</small><h2 id="product-title">{product.name}</h2><p>{product.description}</p><div><Money value={product.price}/><span>◷ 約 {product.pickupMinutes} 分鐘可取</span></div></div>

    <div className="option-section">
      <div className="option-heading"><span>1</span><div><h2>選擇組合</h2><p>揀一個最啱今日心情嘅配搭。</p></div></div>
      <div className="option-stack" role="radiogroup" aria-label="升級組合">
        {(['單點','配飲品','配小食＋飲品'] as JarItem['combo'][]).map(value=><button type="button" role="radio" aria-checked={combo===value} className={combo===value?'selected':''} key={value} onClick={()=>setCombo(value)}>
          <i/><span><strong>{value}</strong><small>{value==='單點'?'只要主餐':value==='配飲品'?'主餐＋精選飲品':'主餐＋小食＋精選飲品'}</small></span><Money value={deltas[value]}/>
        </button>)}
      </div>
    </div>

    <div className="option-section taste-options">
      <div className="option-heading"><span>2</span><div><h2>口味與加配</h2><p>口味必須揀一項，加配可以自由選擇。</p></div></div>
      <h3>口味</h3>
      <div className="choice-grid" role="radiogroup" aria-label="口味">
        {['原味','少飯'].map(value=><button type="button" role="radio" aria-checked={options.includes(value)} className={options.includes(value)?'selected':''} key={value} onClick={()=>setOptions(current=>[...current.filter(item=>item!=='原味'&&item!=='少飯'),value])}>{value}</button>)}
      </div>
      <h3>加配</h3>
      <div className="option-stack">
        {['加蛋','加芝士'].map((value,index)=><button type="button" role="checkbox" aria-checked={options.includes(value)} className={options.includes(value)?'selected add-on-row':'add-on-row'} key={value} onClick={()=>toggleOption(value)}><i/><strong>{value}</strong><Money value={index?20:15}/></button>)}
      </div>
    </div>

    <div className="option-section finishing-section">
      <div className="option-heading"><span>3</span><div><h2>數量與備註</h2><p>一次完成，再放入記憶罐。</p></div></div>
      <div className="quantity-row"><strong>數量</strong><span><button type="button" onClick={()=>setQuantity(value=>Math.max(1,value-1))} aria-label="減少數量">−</button><b>{quantity}</b><button type="button" onClick={()=>setQuantity(value=>value+1)} aria-label="增加數量">＋</button></span></div>
      <label className="note-field">特別備註（選填）<textarea rows={3} value={note} onChange={event=>setNote(event.target.value)} placeholder="例如：不要蔥、少辣"/></label>
    </div>

    <div className="sticky-action"><span><small>合計</small><Money value={total}/></span><button type="button" onClick={event=>{
      const rect=heroRef.current?.getBoundingClientRect()??event.currentTarget.getBoundingClientRect();
      onAdd({product,combo,options:Object.freeze([...options]),quantity,note:note.trim()||undefined},{left:rect.left,top:rect.top,width:rect.width,height:rect.height});
    }}>加入記憶罐</button></div>
  </section>;
}

export function JarScreen({items,onBack,onBrowse,onQuantity,onRemove,onCheckout}:Readonly<{
  items:readonly JarItem[];
  onBack:()=>void;
  onBrowse:()=>void;
  onQuantity:(index:number,value:number)=>void;
  onRemove:(index:number)=>void;
  onCheckout:()=>void;
}>){
  const total=jarItemsTotal(items);
  const itemCount=jarItemCount(items);
  const jarLevel=memoryJarLevel(itemCount);
  const jarImage=jarLevel==='full'?A.memoryJarFull:jarLevel==='partial'?A.memoryJarPartial:A.memoryJarEmpty;
  return <section className="app-screen jar-screen" aria-labelledby="jar-title">
    <BackTitle title="記憶罐" onBack={onBack}/>
    <div className={items.length?`jar-heading has-items ${jarLevel}`:'jar-heading is-empty'}><img src={jarImage} alt=""/><div><small>{jarLevel==='full'?'滿滿好味':jarLevel==='partial'?'回憶收集中':'等緊第一份好味'}</small><h2 id="jar-title">{items.length?'美味已收藏':'記憶罐空空的'}</h2><p>{items.length?`記憶罐有 ${itemCount} 件產品；可以繼續揀，最後一次過結帳。`:'遇見想食嘅餐點，就放入記憶罐。'}</p></div></div>
    {items.length?<>
      <div className="jar-list">{items.map((item,index)=><article className="jar-item" key={`${item.product.id}-${index}`}>
        <img src={item.product.image} alt=""/>
        <div><h3>{item.product.name}</h3><p>{item.combo}・{item.options.join('・')}</p>{item.note&&<small>備註：{item.note}</small>}<Money value={jarTotal(item)}/></div>
        <button className="jar-remove" type="button" onClick={()=>onRemove(index)} aria-label={`移除${item.product.name}`}>移除</button>
        <div className="mini-stepper"><button type="button" onClick={()=>onQuantity(index,Math.max(1,item.quantity-1))} aria-label={`減少${item.product.name}數量`}>−</button><b>{item.quantity}</b><button type="button" onClick={()=>onQuantity(index,item.quantity+1)} aria-label={`增加${item.product.name}數量`}>＋</button></div>
      </article>)}</div>
      <button className="jar-add-more" type="button" onClick={onBrowse}>＋ 繼續揀餐</button>
      <label className="note-field">整張訂單備註（選填）<textarea rows={3} placeholder="有需要先話俾舖頭知"/></label>
      <div className="summary-card"><span>共 {items.length} 款餐點</span><Money value={total}/><span>預計取餐</span><b>約 30 分鐘</b></div>
    </>:<div className="empty-state jar-empty-state"><img src={A.memoryJarEmpty} alt="空的記憶罐"/><h2>記憶罐仲係空嘅</h2><p>遇見想食嘅餐點，就收藏入嚟。</p><button type="button" onClick={onBrowse}>開始揀餐</button></div>}
    {items.length>0&&<div className="sticky-action"><span><small>整張訂單合計</small><Money value={total}/></span><button type="button" onClick={onCheckout}>一次過結帳 <b aria-hidden="true">›</b></button></div>}
  </section>;
}

export function CheckoutScreen({items,onBack}:Readonly<{
  items:readonly JarItem[];
  onBack:()=>void;
}>){
  const [step,setStep]=useState(0);
  const [name,setName]=useState('陳先生');
  const [phone,setPhone]=useState(PREVIEW_CUSTOMER_PHONE);
  const [contactError,setContactError]=useState('');
  const [paymentId,setPaymentId]=useState<PaymentMethodId>(DEFAULT_PAYMENT_METHOD_ID);
  const [proofError,setProofError]=useState('');
  const [couponOpen,setCouponOpen]=useState(false);
  const [couponApplied,setCouponApplied]=useState(false);
  const paymentPickerRef=useRef<HTMLDetailsElement>(null);
  const payment=previewPaymentMethod(paymentId);
  const subtotal=useMemo(()=>jarItemsTotal(items),[items]);
  const total=Math.max(0,subtotal-(couponApplied?PREVIEW_COUPON.discount:0));
  const titles=['取餐資料','付款方式','確認落單'];
  const next=()=>{
    if(!CUSTOMER_ACCEPTANCE.orderSubmission&&step>=2)return;
    if(step===0){
      if(!name.trim()||phone.replace(/\D/g,'').length<8){setContactError('請填寫稱呼及有效電話號碼。');return;}
      setContactError('');
    }
    if(step===1&&payment.requiresProof&&!CUSTOMER_ACCEPTANCE.paymentProofUpload){setProofError('付款及憑證服務未接駁，不能上載憑證或繼續付款。');return;}
    setProofError('');
    setStep(value=>Math.min(2,value+1));
  };

  return <section className="app-screen checkout-screen" aria-label={titles[step]}>
    <BackTitle title={titles[step]} eyebrow={`示範流程 ${step+1} / 3`} onBack={()=>step?setStep(value=>value-1):onBack()}/>
    {step<3&&<div className="progress-steps" aria-label="落單進度"><i className={step>=0?'done':''}>1</i><span/><i className={step>=1?'done':''}>2</i><span/><i className={step>=2?'done':''}>3</i></div>}
    {step===0&&<div className="checkout-stack">
      <label>稱呼<input name="name" value={name} onChange={event=>setName(event.target.value)} autoComplete="name"/></label>
      <label>電話<input name="tel" value={phone} onChange={event=>setPhone(event.target.value)} inputMode="tel" autoComplete="tel"/></label>
      {contactError&&<p className="form-error" role="alert">{contactError}</p>}
      <p className="member-note"><b>首次落單毋須先註冊</b><span>正式版本會建立未啟用會員記錄；之後可自行設定密碼。此預覽唔會儲存個人資料。</span></p>
      <div className="pickup-card"><small>取餐資料</small><h2>舖頭營業中</h2><p>中環皇后大道中 100 號</p><b>◷ 約 30 分鐘可取</b></div>
    </div>}
    {step===1&&<div className="checkout-stack payment-stack">
      <details className="payment-picker" ref={paymentPickerRef}>
        <summary><span>{payment.symbol}</span><b>付款方式<small>{payment.label}・{payment.description}</small></b><em>更改⌄</em></summary>
        <div className="payment-method-options" role="radiogroup" aria-label="可用付款方式">
          {PREVIEW_PAYMENT_METHODS.map(method=><button type="button" role="radio" aria-checked={paymentId===method.id} className={paymentId===method.id?'payment-method-option selected':'payment-method-option'} key={method.id} onClick={()=>{
            setPaymentId(method.id);
            setProofError('');
            paymentPickerRef.current?.removeAttribute('open');
          }}><span>{method.symbol}</span><b>{method.label}<small>{method.description}</small></b><i/></button>)}
        </div>
      </details>
      <button type="button" className="coupon-row" aria-expanded={couponOpen} onClick={()=>setCouponOpen(value=>!value)}><span>◇</span><b>優惠券<small>{couponApplied?PREVIEW_COUPON.title:'查看可用優惠'}</small></b><em>{couponApplied?'已套用':'未選擇'} ›</em></button>
      {couponOpen&&<div className="coupon-picker"><span>◇</span><div><b>{PREVIEW_COUPON.title}</b><small>{PREVIEW_COUPON.description}</small><code>{PREVIEW_COUPON.code}</code></div><button type="button" onClick={()=>{setCouponApplied(value=>!value);setCouponOpen(false);}}>{couponApplied?'移除':'套用'}</button></div>}
      {payment.requiresProof&&<div className="qr-preview"><small>{payment.label} QR 預覽</small><span aria-hidden="true"/><p>付款及憑證服務未接駁。此處只供畫面驗收，請勿付款或提供真實憑證。</p><label htmlFor="payment-proof">上載付款憑證<input id="payment-proof" type="file" accept="image/*" disabled={!CUSTOMER_ACCEPTANCE.paymentProofUpload}/></label>{proofError&&<p className="form-error" role="alert">{proofError}</p>}</div>}
    </div>}
    {step===2&&<div className="checkout-stack review-stack">
      <div><small>餐點</small><b>{items.length} 款餐點</b><span>{items.map(item=>`${item.product.name} × ${item.quantity}`).join('・')}</span></div>
      <div><small>聯絡資料</small><b>{name}・{phone}</b></div>
      <div><small>付款方式</small><b>{payment.label}</b><span>{payment.requiresProof?'付款憑證只會交由舖頭核對，並非已付款確認':'到店自取時付款，唔會進入付款憑證流程'}</span></div>
      {couponApplied&&<div><small>優惠券</small><b>{PREVIEW_COUPON.title}</b><span>已減 ${PREVIEW_COUPON.discount}</span></div>}
      <div><small>整張訂單合計</small><Money value={total}/></div>
      <p className="preview-boundary">落單服務未接駁：不能送出訂單，不會建立正式訂單或確認付款。</p>
    </div>}
    {step<3&&<div className="sticky-action"><span><small>整張訂單合計</small><Money value={total}/></span><button type="button" disabled={step===2&&!CUSTOMER_ACCEPTANCE.orderSubmission} onClick={next}>{step===2?'落單服務未接駁':'下一步'} <b aria-hidden="true">›</b></button></div>}
  </section>;
}
