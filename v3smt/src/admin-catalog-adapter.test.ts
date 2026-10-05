import {describe,expect,it} from 'vitest';
import {projectPublishedMfpCatalog} from './admin-catalog-adapter.ts';
import {createMfpCatalogReadBinding,createMfpPublishedCatalogHttpReader} from './catalog-read-binding.ts';

function published(){
  return {
    schema:'MFK_ADMIN_BROWSER_ACTIVE_READBACK_V1',storeId:'MF01',revision:7,sourceRevision:7,
    publishedAt:'2026-10-05T15:00:00.000Z',adminFingerprint:'admin-7',fingerprint:'source-7',sourceFingerprint:'source-7',
    snapshot:{
      storeSettings:{currency:'HKD'},
      catalog:{
        categories:[{id:'rice',name:'Rice',active:true,position:10},{id:'drink',name:'Drink',active:true,position:20}],
        products:[
          {id:'p1',categoryId:'rice',name:'Riceball',active:true,basePrice:'38.00',description:'Fresh',takeawaySurchargeEnabled:true,takeawayAdjustment:'0.00',modifierGroupIds:['sauce']},
          {id:'p2',categoryId:'drink',name:'Tea',active:true,basePrice:'12.00',modifierGroupIds:[]},
        ],
        modifierGroups:[{id:'sauce',options:[{id:'extra',priceAdjustment:'99.00'}]}],
        combos:[{id:'combo',name:'Set',active:true,basePrice:'45.00',takeawayAdjustment:'0.00',takeawaySurchargeEnabled:true,mainPoolId:'pool',addonPoolIds:[]}],
        comboPools:[{id:'pool',name:'Main',kind:'MAIN_COURSE',active:true,groups:[{
          id:'group',name:'Main choice',required:true,min:1,max:1,position:10,
          bands:[{id:'band',name:'Included',active:true,priceAdjustment:'0.00',priceStatus:'READY',position:10}],
          choices:[{id:'choice',choiceType:'PRODUCT',productId:'p1',label:'',bandId:'band',active:true,priceAdjustment:'2.00',priceStatus:'READY',position:10}],
        }]}],
      },
      optionCenter:{sets:[{
        id:'sauce',name:'Sauce',active:true,required:true,selection:'SINGLE',min:1,max:1,allowQuantities:false,
        options:[
          {id:'normal',name:'Normal',active:true,priceAdjustment:'0.00',position:10},
          {id:'extra',name:'Extra',active:true,priceAdjustment:'1.25',position:20},
        ],
      }],productLinks:[{productId:'p1',setId:'sauce',defaultOptionIds:['normal']}]},
      productMedia:{p1:{publicUrl:'https://media.example/rice.webp'}},
    },
  };
}

describe('published Admin catalog adapter',()=>{
  it('retains exact published provenance without inventing checkpoint sequences',async()=>{
    const input=published();const catalog=await projectPublishedMfpCatalog(input,'MF01');
    expect(catalog.source).toEqual({kind:'ADMIN_PUBLISHED_CONFIGURATION',schema:input.schema,storeId:'MF01',revision:7,sourceRevision:7,publishedAt:input.publishedAt,adminFingerprint:'admin-7',fingerprint:'source-7',sourceFingerprint:'source-7'});
    expect(catalog.source).not.toHaveProperty('appliedSeq');
    expect(catalog.source).not.toHaveProperty('headSeq');
    expect(catalog.source).not.toHaveProperty('appliedAt');
  });

  it('maps actual options/defaults/media and uses optionCenter instead of its stale legacy mirror',async()=>{
    const catalog=await projectPublishedMfpCatalog(published(),'MF01');
    expect(catalog.products[0]).toMatchObject({productId:'p1',name:'Riceball',description:'Fresh',imageUrl:'https://media.example/rice.webp',publishedUnitPrice:{factId:'ADMIN-PRODUCT-BASE:p1',amountMinor:3800,currency:'HKD',revision:7},serviceModeAdjustments:{takeaway:{factId:'ADMIN-SERVICE-MODE:p1',amountMinor:100}},optionSets:[{id:'sauce',required:true,selection:'SINGLE',min:1,max:1,options:[{id:'normal',defaultSelected:true},{id:'extra',defaultSelected:false,priceAdjustment:{amountMinor:125}}]}]});
    expect(catalog.products[1].optionSets).toEqual([]);
    expect(catalog.products[1].serviceModeAdjustments).toEqual({});
    expect(catalog.products[0].optionSets[0].options[1].priceAdjustment.factId).toBe('ADMIN-OPTION:162e265a57e912649e258ac8ebf4796fe430cee31e0806b2b5ec23fd3d3dc540');
  });

  it('retains combo child identity and separate base/band/choice facts without adding child surcharge',async()=>{
    const catalog=await projectPublishedMfpCatalog(published(),'MF01');
    expect(catalog.combos[0]).toMatchObject({id:'combo',mainPoolId:'pool',addonPoolIds:[],publishedBasePrice:{factId:'ADMIN-COMBO-BASE:combo',amountMinor:4500},serviceModeAdjustments:{takeaway:{factId:'ADMIN-COMBO-SERVICE-MODE:combo',amountMinor:100}}});
    expect(catalog.comboPools[0].groups[0]).toMatchObject({id:'group',required:true,min:1,max:1,subPools:[{id:'band',priceAdjustment:{amountMinor:0},choices:[{id:'choice',type:'PRODUCT',productId:'p1',label:'Riceball',priceAdjustment:{amountMinor:200}}]}]});
    expect(catalog.comboPools[0].groups[0].subPools[0].choices[0]).not.toHaveProperty('serviceModeAdjustments');
    expect(catalog.comboPools[0].groups[0].subPools[0].priceAdjustment.factId).toBe('ADMIN-COMBO-BAND:545e423509b01d04a417d185e82f3f0a1476ebcfa9748c65963feb7de7b51c21');
    expect(catalog.comboPools[0].groups[0].subPools[0].choices[0].priceAdjustment.factId).toBe('ADMIN-COMBO-CHOICE:6f33486799daeb4dbcd71f203f450dcb5f2d9612c6257bf5500bdbe61b78c400');
  });

  it('keeps required selections unselected when no explicit product default exists',async()=>{
    const input=published();input.snapshot.optionCenter.productLinks[0].defaultOptionIds=[];
    const catalog=await projectPublishedMfpCatalog(input,'MF01');
    expect(catalog.products[0].optionSets[0].required).toBe(true);
    expect(catalog.products[0].optionSets[0].options.every(option=>!option.defaultSelected)).toBe(true);
  });

  it('returns isolated immutable values and leaves the published input unchanged',async()=>{
    const input=published();const before=structuredClone(input);const catalog=await projectPublishedMfpCatalog(input,'MF01');
    expect(input).toEqual(before);expect(Object.isFrozen(catalog.products[0].optionSets[0].options)).toBe(true);
    input.snapshot.catalog.products[0].name='Changed';input.snapshot.optionCenter.productLinks[0].defaultOptionIds=[];
    expect(catalog.products[0].name).toBe('Riceball');expect(catalog.products[0].optionSets[0].options[0].defaultSelected).toBe(true);
  });

  it.each(['', '1.000', '1e2', '-1.00', '90071992547409.92'])('does not fabricate a ready base price from %j',async basePrice=>{
    const input=published();input.snapshot.catalog.products[0].basePrice=basePrice;
    const catalog=await projectPublishedMfpCatalog(input,'MF01');
    expect(catalog.products[0]).toMatchObject({priceReady:false,publishedUnitPrice:null});
  });

  it('preserves exact signed option adjustments',async()=>{
    const input=published();input.snapshot.optionCenter.sets[0].options[1].priceAdjustment='-1.25';
    const catalog=await projectPublishedMfpCatalog(input,'MF01');
    expect(catalog.products[0].optionSets[0].options[1].priceAdjustment.amountMinor).toBe(-125);
  });

  it('reports unrepresentable selected option facts rather than rounding or dropping them',async()=>{
    const input=published();input.snapshot.optionCenter.sets[0].options[0].priceAdjustment='0.001';
    await expect(projectPublishedMfpCatalog(input,'MF01')).rejects.toThrow('MFP_ADMIN_CATALOG_MONEY_UNBOUND');
  });

  it('rejects an unresolved configured default without replacing it',async()=>{
    const input=published();input.snapshot.optionCenter.productLinks[0].defaultOptionIds=['missing'];
    await expect(projectPublishedMfpCatalog(input,'MF01')).rejects.toThrow('MFP_ADMIN_CATALOG_DEFAULT_UNBOUND');
  });

  it('requires published currency and preserves inactive product filtering',async()=>{
    const input=published();input.snapshot.catalog.products[1].active=false;
    expect((await projectPublishedMfpCatalog(input,'MF01')).products.map(product=>product.productId)).toEqual(['p1']);
    input.snapshot.storeSettings.currency='';
    await expect(projectPublishedMfpCatalog(input,'MF01')).rejects.toThrow('MFP_ADMIN_CATALOG_CURRENCY_UNBOUND');
  });

  it('requires published rather than preview/draft data from the selected store',async()=>{
    await expect(projectPublishedMfpCatalog({...published(),storeId:'OTHER'},'MF01')).rejects.toThrow('MFP_ADMIN_CATALOG_STORE_MISMATCH');
    await expect(projectPublishedMfpCatalog({...published(),preview:true},'MF01')).rejects.toThrow('MFP_ADMIN_CATALOG_PREVIEW_OR_DRAFT');
    await expect(projectPublishedMfpCatalog({...published(),draftId:'D1'},'MF01')).rejects.toThrow('MFP_ADMIN_CATALOG_PREVIEW_OR_DRAFT');
  });

  it('retains add-on pool kind and the configured label-only choice',async()=>{
    const input=published();
    const addon={...input.snapshot.catalog.comboPools[0],id:'addon',kind:'ADDON',addonKind:'DRINK',groups:[{
      ...input.snapshot.catalog.comboPools[0].groups[0],id:'drink-group',
      choices:[{id:'label',choiceType:'LABEL',label:'No drink',bandId:'band',active:true,priceAdjustment:'-1.00',priceStatus:'READY',position:10}],
    }]};
    const data={...input,snapshot:{...input.snapshot,catalog:{...input.snapshot.catalog,combos:[{...input.snapshot.catalog.combos[0],addonPoolIds:['addon']}],comboPools:[...input.snapshot.catalog.comboPools,addon]}}};
    const catalog=await projectPublishedMfpCatalog(data,'MF01');
    expect(catalog.combos[0].addonPoolIds).toEqual(['addon']);
    expect(catalog.comboPools[1]).toMatchObject({id:'addon',kind:'ADDON',addonKind:'DRINK',groups:[{id:'drink-group',subPools:[{choices:[{id:'label',type:'LABEL',label:'No drink',priceAdjustment:{amountMinor:-100}}]}]}]});
  });
});

describe('published catalog read binding',()=>{
  it('reads the existing canonical GET path with supplied login headers and performs no business writes',async()=>{
    const requests:Request[]=[];
    const reader=createMfpPublishedCatalogHttpReader({storeId:'MF01',apiBase:'https://admin.example',readHeaders:()=>({'x-mfk-admin-session':'fixture-session'}),fetcher:async(input,init)=>{requests.push(new Request(input,init));return Response.json(published());}});
    const binding=createMfpCatalogReadBinding({storeId:'MF01',readPublished:reader});
    expect(binding.getSnapshot().catalog).toBeNull();
    expect((await binding.readCatalog()).products[0].productId).toBe('p1');
    expect(requests).toHaveLength(1);expect(requests[0].url).toBe('https://admin.example/api/admin-browser/active?storeId=MF01');
    expect(requests[0].method).toBe('GET');expect(requests[0].cache).toBe('no-store');expect(requests[0].headers.get('x-mfk-admin-session')).toBe('fixture-session');
  });

  it('coalesces an active read and preserves LKG when the next read fails',async()=>{
    let release!:(value:unknown)=>void;let reads=0;
    const binding=createMfpCatalogReadBinding({storeId:'MF01',readPublished:()=>{reads++;return new Promise(resolve=>{release=resolve;});}});
    const first=binding.readCatalog();const duplicate=binding.readCatalog();expect(duplicate).toBe(first);expect(reads).toBe(1);
    release(published());const catalog=await first;
    const next=binding.readCatalog();release({});await expect(next).rejects.toThrow();
    expect(binding.getSnapshot().catalog).toBe(catalog);expect(binding.getSnapshot().reading).toBe(false);expect(binding.getSnapshot().lastError).not.toBeNull();
  });

  it('coalesces a refresh requested synchronously by a reading-state subscriber',async()=>{
    let reads=0;let refreshed=false;let nested:Promise<unknown>|undefined;
    const binding=createMfpCatalogReadBinding({storeId:'MF01',readPublished:async()=>{reads++;return published();}});
    binding.subscribe(()=>{if(binding.getSnapshot().reading&&!refreshed){refreshed=true;nested=binding.readCatalog();}});
    const first=binding.readCatalog();await Promise.all([first,nested]);
    expect(reads).toBe(1);expect(nested).toBe(first);
  });

  it('uses publish time for freshness even when revision ordering differs',async()=>{
    let input=published();const binding=createMfpCatalogReadBinding({storeId:'MF01',readPublished:async()=>input});
    await binding.readCatalog();
    input={...published(),revision:6,sourceRevision:6,publishedAt:'2026-10-05T15:01:00.000Z',fingerprint:'source-6',sourceFingerprint:'source-6'};
    const latest=await binding.readCatalog();expect(latest.source.publishedAt).toBe(input.publishedAt);
    input=published();await expect(binding.readCatalog()).rejects.toThrow('MFP_ADMIN_CATALOG_PUBLICATION_STALE');
    expect(binding.getSnapshot().catalog).toBe(latest);
  });

  it('surfaces HTTP failure without inventing an empty catalog',async()=>{
    const reader=createMfpPublishedCatalogHttpReader({storeId:'MF01',readHeaders:()=>({}),fetcher:async()=>Response.json({code:'ADMIN_CONFIG_NOT_PUBLISHED'},{status:404})});
    const binding=createMfpCatalogReadBinding({storeId:'MF01',readPublished:reader});
    await expect(binding.readCatalog()).rejects.toThrow('ADMIN_CONFIG_NOT_PUBLISHED');expect(binding.getSnapshot().catalog).toBeNull();
  });

  it('retains LKG for conflicting publish identity and notifies subscribers of read completion',async()=>{
    let input=published();const binding=createMfpCatalogReadBinding({storeId:'MF01',readPublished:async()=>input});
    const observed:boolean[]=[];const stop=binding.subscribe(()=>observed.push(binding.getSnapshot().reading));
    const current=await binding.readCatalog();expect(observed[0]).toBe(true);expect(observed.at(-1)).toBe(false);
    input={...published(),fingerprint:'other',sourceFingerprint:'other'};
    await expect(binding.readCatalog()).rejects.toThrow('MFP_ADMIN_CATALOG_PUBLICATION_CONFLICT');
    expect(binding.getSnapshot().catalog).toBe(current);stop();
  });
});
