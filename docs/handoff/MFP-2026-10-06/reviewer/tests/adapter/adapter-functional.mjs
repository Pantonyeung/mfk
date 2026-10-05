import {root} from '../source-root.mjs';
import assert from 'node:assert/strict';
const {createMfkAdminConfigEnvelope}=await import(new URL('contracts/admin-config-sync-v1.ts',root));
const {browserSafeAdminActiveReadback}=await import(new URL('contracts/admin-browser-active-readback-v1.ts',root));
const {projectPublishedMfpCatalog}=await import(new URL('v3smt/src/admin-catalog-adapter.ts',root));
const {createMfpCatalogReadBinding,createMfpPublishedCatalogHttpReader}=await import(new URL('v3smt/src/catalog-read-binding.ts',root));

function snapshot(){return {
  storeSettings:{currency:'HKD'},
  catalog:{categories:[{id:'food',name:'Food',active:true,position:10}],products:[
    {id:'p1',categoryId:'food',name:'Riceball',active:true,basePrice:'38.00',modifierGroupIds:['sauce'],takeawayAdjustment:'',takeawaySurchargeEnabled:true},
    {id:'p2',categoryId:'food',name:'Inactive',active:false,basePrice:'7.00',modifierGroupIds:[]},
    {id:'p3',categoryId:'food',name:'Awaiting price',active:true,basePrice:'',modifierGroupIds:[]},
  ],modifierGroups:[{id:'sauce',options:[{id:'extra',priceAdjustment:'99.00'}]}],
  combos:[{id:'meal',name:'Meal',active:true,basePrice:'45.00',takeawayAdjustment:'0.00',takeawaySurchargeEnabled:true,mainPoolId:'main',addonPoolIds:[]}],
  comboPools:[{id:'main',name:'Main',kind:'MAIN_COURSE',active:true,groups:[{id:'g',name:'Group',required:true,min:1,max:1,position:10,
    bands:[{id:'b',name:'Band',active:true,position:10,priceAdjustment:'-0.25',priceStatus:'READY'}],
    choices:[{id:'choice',choiceType:'PRODUCT',productId:'p1',label:'',active:true,position:10,bandId:'b',priceAdjustment:'2.00',priceStatus:'READY'},
      {id:'inactive-child',choiceType:'PRODUCT',productId:'p2',label:'',active:true,position:20,bandId:'b',priceAdjustment:'0.00',priceStatus:'READY'}]}]}]},
  optionCenter:{sets:[{id:'sauce',name:'Sauce',active:true,required:true,selection:'MULTI',min:2,max:2,allowQuantities:false,
    options:[{id:'normal',name:'Normal',active:true,position:10,priceAdjustment:'0.00'},
      {id:'extra',name:'Extra',active:true,position:20,priceAdjustment:'-1.25'}]}],
    productLinks:[{productId:'p1',setId:'sauce',defaultOptionIds:['normal']}]},
  productMedia:{p1:{publicUrl:'https://media.example/rice.webp'}},
};}
function published(data=snapshot(),revision=7,publishedAt='2026-10-05T15:00:00.000Z'){
  return browserSafeAdminActiveReadback(createMfkAdminConfigEnvelope({storeId:'MF01',revision,publishedAt,adminFingerprint:'admin-'+revision,snapshot:data}));
}
let passed=0,failed=0;
async function check(name,run){try{await run();passed++;console.log('PASS '+name);}catch(error){failed++;console.log('FAIL '+name+': '+error);}}
await check('actual Admin envelope/browser-readback producer compatibility and provenance',async()=>{
  const input=published(),before=structuredClone(input),catalog=await projectPublishedMfpCatalog(input,'MF01');
  assert.equal(catalog.source.sourceFingerprint,input.sourceFingerprint);
  assert.equal(catalog.source.adminFingerprint,input.adminFingerprint);assert.equal(catalog.source.publishedAt,input.publishedAt);
  assert.equal(catalog.source.revision,7);assert.equal(catalog.source.kind,'ADMIN_PUBLISHED_CONFIGURATION');
  assert.equal('appliedSeq' in catalog.source,false);assert.deepEqual(input,before);
  assert.equal(catalog.products[0].imageUrl,'https://media.example/rice.webp');
});
await check('exact signed facts, authoritative optionCenter and partial required defaults',async()=>{
  const catalog=await projectPublishedMfpCatalog(published(),'MF01'),product=catalog.products[0],set=product.optionSets[0];
  assert.equal(product.publishedUnitPrice.amountMinor,3800);assert.equal(product.serviceModeAdjustments.takeaway.amountMinor,100);
  assert.equal(set.required,true);assert.equal(set.min,2);assert.equal(set.max,2);assert.equal(set.selection,'MULTI');
  assert.deepEqual(set.options.filter(option=>option.defaultSelected).map(option=>option.id),['normal']);
  assert.equal(set.options[1].priceAdjustment.amountMinor,-125);assert.equal(set.options[1].priceAdjustment.revision,7);
  assert.equal(product.publishedUnitPrice.currency,'HKD');
});
await check('inactive rows, unready base and combo child facts retain published behavior',async()=>{
  const catalog=await projectPublishedMfpCatalog(published(),'MF01');
  assert.deepEqual(catalog.products.map(product=>product.productId),['p1','p3']);
  assert.equal(catalog.products[1].priceReady,false);assert.equal(catalog.products[1].publishedUnitPrice,null);
  const band=catalog.comboPools[0].groups[0].subPools[0];
  assert.equal(band.priceAdjustment.amountMinor,-25);assert.equal(band.choices[0].productId,'p1');
  assert.equal(band.choices[0].priceAdjustment.amountMinor,200);assert.equal(band.choices[1].sellable,false);
  assert.equal(catalog.combos[0].serviceModeAdjustments.takeaway.amountMinor,100);
  assert.equal('serviceModeAdjustments' in band.choices[0],false);
});
await check('projected defaults and nested rows are detached and immutable',async()=>{
  const input=published(),catalog=await projectPublishedMfpCatalog(input,'MF01');
  input.snapshot.optionCenter.productLinks[0].defaultOptionIds.push('extra');input.snapshot.catalog.products[0].name='Changed';
  assert.equal(catalog.products[0].name,'Riceball');assert.equal(catalog.products[0].optionSets[0].options[1].defaultSelected,false);
  assert.equal(Object.isFrozen(catalog.comboPools[0].groups[0].subPools[0].choices),true);
  assert.equal(Object.isFrozen(catalog.products[0].optionSets[0].options[0]),true);
});
await check('concurrent reads share one promise; transport failure retains LKG and recovery works',async()=>{
  let release,reject,reads=0;
  const binding=createMfpCatalogReadBinding({storeId:'MF01',readPublished:()=>{reads++;return new Promise((resolve,fail)=>{release=resolve;reject=fail;});}});
  const first=binding.readCatalog(),same=binding.readCatalog();assert.equal(first,same);assert.equal(reads,1);assert.equal(binding.getSnapshot().reading,true);
  release(published());const old=await first;
  const failedRead=binding.readCatalog();reject(new Error('synthetic transport unavailable'));
  await assert.rejects(failedRead,/synthetic transport unavailable/);assert.equal(binding.getSnapshot().catalog,old);assert.equal(binding.getSnapshot().reading,false);
  assert.equal(binding.getSnapshot().lastError,'synthetic transport unavailable');
  const recovered=binding.readCatalog();release(published(snapshot(),6,'2026-10-05T15:01:00.000Z'));
  assert.equal((await recovered).source.revision,6);assert.equal(binding.getSnapshot().lastError,null);assert.equal(reads,3);
});
await check('mapping failures retain LKG and a subsequent explicit read succeeds',async()=>{
  let input=published();const binding=createMfpCatalogReadBinding({storeId:'MF01',readPublished:async()=>input});
  const old=await binding.readCatalog();const changed=snapshot();changed.optionCenter.sets[0].options[1].priceAdjustment='0.001';
  input=published(changed,8,'2026-10-05T15:01:00.000Z');await assert.rejects(binding.readCatalog(),/MFP_ADMIN_CATALOG_MONEY_UNBOUND/);
  assert.equal(binding.getSnapshot().catalog,old);assert.equal(binding.getSnapshot().reading,false);
  input=published(snapshot(),8,'2026-10-05T15:01:00.000Z');assert.equal((await binding.readCatalog()).source.revision,8);
});
await check('completion subscriber refresh coalesces active read and releases it afterward',async()=>{
  let reads=0,nested;const binding=createMfpCatalogReadBinding({storeId:'MF01',readPublished:async()=>{reads++;return published();}});
  const stop=binding.subscribe(()=>{if(!binding.getSnapshot().reading&&binding.getSnapshot().catalog&&!nested)nested=binding.readCatalog();});
  const first=binding.readCatalog();await first;assert.equal(nested,first);assert.equal(reads,1);
  stop();await binding.readCatalog();assert.equal(reads,2);
});
await check('existing HTTP route returns actual produced readback without writes',async()=>{
  const observed=[];const read=createMfpPublishedCatalogHttpReader({storeId:'MF01',apiBase:'https://admin.example/',readHeaders:()=>({'x-mfk-admin-session':'synthetic'}),
    fetcher:async(url,init)=>{observed.push({url,init});return Response.json(published());}});
  const binding=createMfpCatalogReadBinding({storeId:'MF01',readPublished:read});await binding.readCatalog();
  assert.equal(observed.length,1);assert.equal(observed[0].url,'https://admin.example/api/admin-browser/active?storeId=MF01');
  assert.equal(observed[0].init.method,'GET');assert.equal(observed[0].init.cache,'no-store');assert.equal(observed[0].init.headers.get('accept'),'application/json');
});
console.log(`WORKER2 ADAPTER FUNCTIONAL: ${passed} passed, ${failed} failed; synthetic published reads only`);
process.exitCode=failed?1:0;
