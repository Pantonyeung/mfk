import {validateMfkAdminBrowserActiveReadback,type MfkAdminBrowserActiveReadback} from '../../contracts/admin-browser-active-readback-v1.ts';
import type {MfpOrderingCatalog,MfpOrderingCombo,MfpOrderingComboPool,MfpOrderingOption,MfpOrderingOptionSet,MfpOrderingProduct,MfpPublishedMoneyFact,MfpServiceMode} from './ordering-domain.ts';

export type MfpPublishedAdminCatalogSource=Readonly<Pick<MfkAdminBrowserActiveReadback,
  'schema'|'storeId'|'revision'|'sourceRevision'|'publishedAt'|'adminFingerprint'|'fingerprint'|'sourceFingerprint'>
  &{kind:'ADMIN_PUBLISHED_CONFIGURATION'}>;

// Admin publication provenance is not a Store Kernel checkpoint/HeadSeq.
export interface MfpPublishedAdminCatalog extends Omit<MfpOrderingCatalog,'source'>{
  readonly source:MfpPublishedAdminCatalogSource;
}

type Row=Readonly<Record<string,unknown>>;
const INVALID='MFP_ADMIN_CATALOG_INVALID';
const MAX_MINOR=9_007_199_254_740_991n;
function fail(code:string=INVALID):never{throw new Error(code);}
function record(value:unknown):Row{
  return value&&typeof value==='object'&&!Array.isArray(value)?value as Row:fail();
}
function text(value:unknown):string{
  return typeof value==='string'&&value.length>0&&value===value.trim()&&value.length<=160?value:fail();
}
function rows(value:unknown,optional=false):readonly Row[]{
  if(value===undefined&&optional)return [];
  return Array.isArray(value)&&value.length<=1000?value.map(record):fail();
}
function ids(value:unknown):readonly string[]{
  if(!Array.isArray(value)||value.length>1000)return fail();
  const result=value.map(text);
  return new Set(result).size===result.length?result:fail();
}
function indexed(value:unknown,optional=false):Map<string,Row>{
  const result=new Map<string,Row>();
  for(const row of rows(value,optional)){
    const id=text(row.id);if(result.has(id))fail();result.set(id,row);
  }
  return result;
}
function boolean(value:unknown,optional=false):boolean{
  if(value===undefined&&optional)return true;
  return typeof value==='boolean'?value:fail();
}
function position(value:unknown,fallback:number):number{
  if(value===undefined)return fallback;
  return Number.isSafeInteger(value)?Number(value):fail();
}
function bounds(row:Row){
  const min=row.min,max=row.max,required=boolean(row.required);
  if(!Number.isSafeInteger(min)||!Number.isSafeInteger(max)||Number(min)<0||Number(max)>999||Number(max)<Number(min)||(required&&Number(min)<1))return fail();
  return {min:Number(min),max:Number(max),required};
}
function ordered<T extends {position:number;id:string}>(values:T[]):readonly T[]{
  return Object.freeze(values.sort((a,b)=>a.position-b.position||a.id.localeCompare(b.id)));
}
// Representation of published decimal facts only. Formal totals remain native quote output.
function exactMinor(value:unknown):bigint|null{
  if(typeof value!=='string')return null;
  if(!/^-?[0-9]{1,14}(?:\.[0-9]{1,2})?$/.test(value))return null;
  const [whole,fraction='']=value.replace(/^-/,'').split('.');
  const amount=(BigInt(whole)*100n+BigInt(fraction.padEnd(2,'0')))*(value.startsWith('-')?-1n:1n);
  return amount>=-MAX_MINOR&&amount<=MAX_MINOR?amount:null;
}
function price(row:Row,key:string,nonnegative=false,requireReady=false):bigint|null{
  if((requireReady||row.priceStatus!==undefined)&&row.priceStatus!=='READY')return null;
  const value=exactMinor(row[key]);
  return value===null||nonnegative&&value<0n?null:value;
}
async function factId(role:string,identities:readonly string[],single=false){
  const plain=`ADMIN-${role}:${identities[0]}`;
  if(single&&plain.length<=160)return plain;
  // Matches FormalQuoteSelectionResolver's length-delimited identity, including UTF-16 lengths.
  const input=identities.map(id=>`${id.length}:${id}`).join('');
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(input));
  return `ADMIN-${role}:`+Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('');
}
function moneyFactory(currency:string,revision:number){
  return async(role:string,identities:readonly string[],amount:bigint|null,single=false):Promise<MfpPublishedMoneyFact>=>{
    if(amount===null||amount<-MAX_MINOR||amount>MAX_MINOR)return fail('MFP_ADMIN_CATALOG_MONEY_UNBOUND');
    return Object.freeze({factId:await factId(role,identities,single),amountMinor:Number(amount),currency,revision});
  };
}
type Money=ReturnType<typeof moneyFactory>;
async function serviceFacts(row:Row,id:string,combo:boolean,money:Money):Promise<Readonly<Partial<Record<MfpServiceMode,MfpPublishedMoneyFact>>>>{
  let amount=0n;
  const adjustment=row.takeawayAdjustment;
  if(combo||adjustment!==undefined&&adjustment!==null&&adjustment!==''){
    const published=price(row,'takeawayAdjustment');
    if(published===null)return fail('MFP_ADMIN_CATALOG_MONEY_UNBOUND');
    amount=published;
  }
  if(combo||row.takeawaySurchargeEnabled!==undefined){
    if(boolean(row.takeawaySurchargeEnabled))amount+=100n;
  }
  return Object.freeze(amount===0n?{}:{takeaway:await money(combo?'COMBO-SERVICE-MODE':'SERVICE-MODE',[id],amount,true)});
}
async function productOptions(product:Row,center:Row|null,money:Money):Promise<readonly MfpOrderingOptionSet[]>{
  const productId=text(product.id);
  const legacy=product.modifierGroupIds===undefined?null:ids(product.modifierGroupIds);
  if(!center){if(legacy?.length)fail('MFP_ADMIN_CATALOG_OPTIONS_UNBOUND');return Object.freeze([]);}
  const sets=indexed(center.sets);
  const links=rows(center.productLinks).filter(link=>text(link.productId)===productId);
  const seen=new Set<string>();
  const result:MfpOrderingOptionSet[]=[];
  for(const link of links){
    const setId=text(link.setId);if(seen.has(setId))fail();seen.add(setId);
    const set=sets.get(setId);if(!set||!boolean(set.active))fail('MFP_ADMIN_CATALOG_OPTIONS_UNBOUND');
    const selection=set.selection;
    if(selection!=='SINGLE'&&selection!=='MULTI')fail();
    const limits=bounds(set);
    if(selection==='SINGLE'&&limits.max>1)fail();
    if(boolean(set.allowQuantities))fail('FORMAL_QUOTE_OPTION_QUANTITIES_UNSUPPORTED');
    const defaults=new Set(ids(link.defaultOptionIds));
    const options:MfpOrderingOption[]=[];
    let index=0;
    for(const [id,option] of indexed(set.options)){
      const fallback=index++;
      if(!boolean(option.active))continue;
      options.push(Object.freeze({id,name:text(option.name),defaultSelected:defaults.has(id),sellable:true,position:position(option.position,fallback),priceAdjustment:await money('OPTION',[productId,setId,id],price(option,'priceAdjustment'))}));
    }
    if([...defaults].some(id=>!options.some(option=>option.id===id)))fail('MFP_ADMIN_CATALOG_DEFAULT_UNBOUND');
    result.push(Object.freeze({id:setId,name:text(set.name),selection,...limits,options:ordered(options)}));
  }
  if(legacy&&(legacy.length!==seen.size||legacy.some(id=>!seen.has(id))))fail('MFP_ADMIN_CATALOG_OPTIONS_UNBOUND');
  return Object.freeze(result);
}

export async function projectPublishedMfpCatalog(input:unknown,storeId:string):Promise<MfpPublishedAdminCatalog>{
  const raw=record(input),rawSnapshot=record(raw.snapshot);
  for(const row of [raw,rawSnapshot]){
    if(row.preview===true||row.previewMode===true||row.source==='PREVIEW'||row.source==='preview'||Object.hasOwn(row,'draftId')||Object.hasOwn(row,'workingSnapshot'))fail('MFP_ADMIN_CATALOG_PREVIEW_OR_DRAFT');
  }
  const published=validateMfkAdminBrowserActiveReadback(structuredClone(raw));
  if(published.storeId!==storeId)fail('MFP_ADMIN_CATALOG_STORE_MISMATCH');
  const snapshot=published.snapshot,catalog=record(snapshot.catalog),settings=record(snapshot.storeSettings);
  const currency=settings.currency;
  if(typeof currency!=='string'||!/^[A-Z]{3}$/.test(currency)||new Intl.NumberFormat('en',{style:'currency',currency}).resolvedOptions().maximumFractionDigits!==2)fail('MFP_ADMIN_CATALOG_CURRENCY_UNBOUND');
  const money=moneyFactory(currency,published.sourceRevision);
  const source:MfpPublishedAdminCatalogSource=Object.freeze({kind:'ADMIN_PUBLISHED_CONFIGURATION',schema:published.schema,storeId:published.storeId,revision:published.revision,sourceRevision:published.sourceRevision,publishedAt:published.publishedAt,adminFingerprint:published.adminFingerprint,fingerprint:published.fingerprint,sourceFingerprint:published.sourceFingerprint});
  const categories=ordered([...indexed(catalog.categories)].flatMap(([id,row],index)=>boolean(row.active,true)?[{id,label:text(row.name),position:position(row.position,(index+1)*10)}]:[]).map(category=>Object.freeze(category)));
  const categoryIds=new Set(categories.map(category=>category.id));
  const center=snapshot.optionCenter===undefined?null:record(snapshot.optionCenter);
  const media=snapshot.productMedia===undefined?{}:record(snapshot.productMedia);
  const rawProducts=indexed(catalog.products);
  const products:MfpOrderingProduct[]=[];
  const productPositions=new Map<string,number>();
  for(const [id,row] of rawProducts){
    if(!boolean(row.active,true)||!categoryIds.has(text(row.categoryId)))continue;
    const amount=price(row,'basePrice',true);
    const image=media[id]===undefined?{}:record(media[id]);
    const imageUrl=[image.publicUrl,image.canonicalImageRef,row.imageRef].find(value=>typeof value==='string'&&value.length>0) as string|undefined;
    productPositions.set(id,position(row.legacySourcePosition,productPositions.size));
    products.push(Object.freeze({productId:id,categoryId:text(row.categoryId),name:text(row.name),...(typeof row.description==='string'&&row.description?{description:row.description}:{}),...(imageUrl?{imageUrl}:{}),sellable:true,priceReady:amount!==null,publishedUnitPrice:amount===null?null:await money('PRODUCT-BASE',[id],amount,true),serviceModeAdjustments:await serviceFacts(row,id,false,money),optionSets:await productOptions(row,center,money)}));
  }
  products.sort((a,b)=>categories.findIndex(category=>category.id===a.categoryId)-categories.findIndex(category=>category.id===b.categoryId)||productPositions.get(a.productId)!-productPositions.get(b.productId)!||a.productId.localeCompare(b.productId));
  const productIds=new Set(products.map(product=>product.productId));
  const comboPools:MfpOrderingComboPool[]=[];
  for(const [id,pool] of indexed(catalog.comboPools,true)){
    if(!boolean(pool.active))continue;
    if(pool.kind!=='MAIN_COURSE'&&pool.kind!=='ADDON')fail();
    const groups=[];
    for(const [groupId,group] of indexed(pool.groups)){
      const limits=bounds(group),bands=indexed(group.bands),choices=indexed(group.choices),subPools=[];
      for(const [bandId,band] of bands){
        if(!boolean(band.active))continue;
        const mappedChoices=[];
        for(const [choiceId,choice] of choices){
          if(!boolean(choice.active)||text(choice.bandId)!==bandId)continue;
          const type=choice.choiceType;
          if(type!=='PRODUCT'&&type!=='LABEL'&&type!=='NONE')fail();
          const productId=type==='PRODUCT'?text(choice.productId):undefined;
          if(productId&&!rawProducts.has(productId))fail('MFP_ADMIN_CATALOG_COMBO_PRODUCT_UNBOUND');
          if(!productId&&choice.productId!==undefined&&choice.productId!==null)fail();
          const label=typeof choice.label==='string'&&choice.label?choice.label:productId?text(rawProducts.get(productId)!.name):text(choice.label);
          mappedChoices.push(Object.freeze({id:choiceId,type,...(productId?{productId}:{}),label,sellable:!productId||productIds.has(productId),position:position(choice.position,0),priceAdjustment:await money('COMBO-CHOICE',[id,groupId,bandId,choiceId],price(choice,'priceAdjustment',false,true))}));
        }
        subPools.push(Object.freeze({id:bandId,name:text(band.name),sellable:true,position:position(band.position,0),priceAdjustment:await money('COMBO-BAND',[id,groupId,bandId],price(band,'priceAdjustment',false,true)),choices:ordered(mappedChoices)}));
      }
      for(const choice of choices.values())if(!bands.has(text(choice.bandId)))fail('MFP_ADMIN_CATALOG_COMBO_BAND_UNBOUND');
      groups.push(Object.freeze({id:groupId,name:text(group.name),...limits,position:position(group.position,0),subPools:ordered(subPools)}));
    }
    let addonKind:'SNACK'|'DRINK'|undefined;
    if(pool.kind==='ADDON'){
      const configured=pool.addonKind;
      if(configured!=='SNACK'&&configured!=='DRINK')fail();
      addonKind=configured;
    }
    comboPools.push(Object.freeze({id,name:text(pool.name),kind:pool.kind,...(addonKind?{addonKind}:{}),groups:ordered(groups)}));
  }
  const poolIndex=new Map(comboPools.map(pool=>[pool.id,pool]));
  const combos:MfpOrderingCombo[]=[];
  for(const [id,row] of indexed(catalog.combos,true)){
    if(!boolean(row.active))continue;
    const mainPoolId=row.mainPoolId===undefined||row.mainPoolId===null?undefined:text(row.mainPoolId);
    const addonPoolIds=ids(row.addonPoolIds);
    if(mainPoolId&&(poolIndex.get(mainPoolId)?.kind!=='MAIN_COURSE'||addonPoolIds.includes(mainPoolId))||addonPoolIds.some(poolId=>poolIndex.get(poolId)?.kind!=='ADDON'))fail('MFP_ADMIN_CATALOG_COMBO_POOL_UNBOUND');
    const amount=price(row,'basePrice',true);
    combos.push(Object.freeze({id,name:text(row.name),sellable:true,priceReady:amount!==null,publishedBasePrice:amount===null?null:await money('COMBO-BASE',[id],amount,true),serviceModeAdjustments:await serviceFacts(row,id,true,money),...(mainPoolId?{mainPoolId}:{}),addonPoolIds:Object.freeze(addonPoolIds)}));
  }
  return Object.freeze({source,categories,products:Object.freeze(products),combos:Object.freeze(combos),comboPools:Object.freeze(comboPools)});
}
