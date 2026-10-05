import {renderToStaticMarkup} from 'react-dom/server';
import {describe,expect,it} from 'vitest';
import {createMfpOrderingDomain,mfpComboGroupKey,mfpSelectedComboChoices,type MfpOrderingCatalog} from './ordering-domain.ts';
import {ComboEditor} from './ordering-workspace.tsx';
import {MfpComboHistorySelections} from './order-operations-workspace.tsx';
import {validateMfpCanonicalOrder,type MfpCanonicalOrder} from './order-operations-domain.ts';

const fact=(factId:string,amountMinor:number)=>({factId,amountMinor,currency:'HKD',revision:7});
function catalog():MfpOrderingCatalog{
  return {
    source:{storeId:'MF01',port:'SMT',schemaVersion:1,appliedSeq:7,projectionHash:'p7',appliedAt:'2026-10-05T00:00:00Z'},
    categories:[{id:'food',label:'Food',position:0}],
    products:[{productId:'drink',categoryId:'food',name:'Drink',sellable:true,priceReady:true,
      publishedUnitPrice:fact('drink-base',9000),serviceModeAdjustments:{takeaway:fact('drink-service',300)},
      optionSets:[{id:'milk',name:'Milk',required:true,selection:'SINGLE',min:1,max:1,options:[
        {id:'oat',name:'Oat',defaultSelected:true,sellable:true,position:0,priceAdjustment:fact('oat',200)},
        {id:'soy',name:'Soy',defaultSelected:false,sellable:true,position:1,priceAdjustment:fact('soy',300)},
      ]}]}],
    combos:[{id:'meal',name:'Meal',sellable:true,priceReady:true,publishedBasePrice:fact('meal-base',5000),
      serviceModeAdjustments:{takeaway:fact('meal-service',100)},mainPoolId:'main',addonPoolIds:['addon']}],
    comboPools:['main','addon'].map(id=>({id,name:id,kind:id==='main'?'MAIN_COURSE':'ADDON',groups:[
      {id:'g',name:id,required:true,min:1,max:1,position:0,subPools:[{id:'b',name:'Band',sellable:true,position:0,
        priceAdjustment:fact(`${id}-band`,200),choices:[{id:'choice',type:'PRODUCT',productId:'drink',label:'Drink',
          sellable:true,position:0,priceAdjustment:fact(`${id}-choice`,100)}]}]},
    ]})),
  };
}
const input=(mainOptions?:Readonly<Record<string,readonly string[]>>)=>({cartLineId:'L',comboId:'meal',quantity:2,
  comboSelections:{
    [mfpComboGroupKey('main','g')]:[{subPoolId:'b',choiceId:'choice',...(mainOptions?{optionSelections:mainOptions}:{})}],
    [mfpComboGroupKey('addon','g')]:[{subPoolId:'b',choiceId:'choice'}],
  },
});

describe('Combo child options in the shared MFP ordering path',()=>{
  it('applies child defaults and charges options once per child and combo quantity',()=>{
    const domain=createMfpOrderingDomain(catalog());
    const draft=domain.addCombo(domain.createDraft('takeaway'),input());
    expect(draft.lines[0]?.previewUnitMinor).toBe(6100);
    expect(domain.normalize(draft).previewSubtotalMinor).toBe(12200);
    expect(draft.lines[0]?.comboSelections.map(row=>[row.poolId,row.productId,row.optionSelections])).toEqual([
      ['main','drink',[{optionSetId:'milk',optionIds:['oat']}]],
      ['addon','drink',[{optionSetId:'milk',optionIds:['oat']}]],
    ]);
    expect(new Set(draft.lines[0]?.materialPriceFacts.filter(row=>row.role==='OPTION').map(row=>row.sourceId)).size).toBe(2);
    const explicit=domain.addCombo(domain.createDraft('dine-in'),input({milk:['soy']}));
    expect(explicit.lines[0]?.previewUnitMinor).toBe(6100);
    expect(explicit.lines[0]?.comboSelections[1]?.optionSelections?.[0]?.optionIds).toEqual(['oat']);
  });

  it('keeps explicit empty distinct from default and enforces child required/single/min/max',()=>{
    const source=catalog(),domain=createMfpOrderingDomain(source);
    expect(()=>domain.addCombo(domain.createDraft('dine-in'),input({milk:[]}))).toThrow('MFP_ORDERING_REQUIRED_SELECTION_UNRESOLVED');
    expect(()=>domain.addCombo(domain.createDraft('dine-in'),input({milk:['oat','soy']}))).toThrow('MFP_ORDERING_OPTION_SINGLE_REQUIRED');
    expect(()=>domain.addCombo(domain.createDraft('dine-in'),input({foreign:['oat']}))).toThrow('MFP_ORDERING_OPTION_SET_UNKNOWN');
    const unfinished=domain.addCombo(domain.createDraft('dine-in'),input({milk:[]}),{allowIncomplete:true});
    expect(domain.normalize(unfinished).checkoutReady).toBe(false);
    source.products[0]!.optionSets[0]!.options.forEach(option=>Object.assign(option,{defaultSelected:false}));
    const noDefault=createMfpOrderingDomain(source);
    expect(()=>noDefault.addCombo(noDefault.createDraft('dine-in'),input())).toThrow('MFP_ORDERING_REQUIRED_SELECTION_UNRESOLVED');
    const multi=catalog();
    Object.assign(multi.products[0]!.optionSets[0]!,{selection:'MULTI',min:2,max:2});
    const multiDomain=createMfpOrderingDomain(multi);
    expect(()=>multiDomain.addCombo(multiDomain.createDraft('dine-in'),input({milk:['oat']}))).toThrow('MFP_ORDERING_REQUIRED_SELECTION_UNRESOLVED');
    Object.assign(multi.products[0]!.optionSets[0]!,{required:false,min:0,max:1});
    expect(()=>multiDomain.addCombo(multiDomain.createDraft('dine-in'),input({milk:['oat','soy']}))).toThrow('MFP_ORDERING_OPTION_MAX_EXCEEDED');
  });

  it('retains child options through edit, quantity, service-mode changes and catalog revalidation',()=>{
    const source=catalog(),domain=createMfpOrderingDomain(source);
    const original=domain.addCombo(domain.createDraft('dine-in'),input({milk:['soy']}));
    const selections=original.lines[0]!.comboSelections;
    const switched=domain.setServiceMode(domain.setQuantity(original,'L',3),'takeaway');
    expect(switched.lines[0]?.comboSelections).toEqual(selections);
    expect(domain.normalize(switched).previewSubtotalMinor).toBe(18600);
    const edited=domain.editCombo(switched,{...input(),quantity:3,comboSelections:mfpSelectedComboChoices(switched.lines[0])});
    expect(edited.lines[0]?.comboSelections).toEqual(selections);
    const next=catalog();
    Object.assign(next.products[0]!.optionSets[0]!.options[1]!.priceAdjustment,{amountMinor:400,revision:8});
    const stale=domain.reconcile(edited,next);
    expect(stale.lines[0]?.state).toBe('REVALIDATION_REQUIRED');
    expect(stale.lines[0]?.comboSelections).toEqual(selections);
    expect(stale.lines[0]?.previewUnitMinor).toBe(6200);
  });

  it('renders each selected child editor using its own retained selections',()=>{
    const domain=createMfpOrderingDomain(catalog());
    const draft=domain.addCombo(domain.createDraft('dine-in'),input({milk:['soy']}));
    const html=renderToStaticMarkup(<ComboEditor domain={domain} draft={draft} comboId="meal" line={draft.lines[0]}
      canDraft onSave={()=>{}} onClose={()=>{}}/>);
    expect(html.match(/mfp-combo-child-options/g)).toHaveLength(2);
    expect(html).toContain('Milk');
    expect(html).toContain('Oat');
    expect(html).toContain('Soy');
    expect(html).toContain('HK$61.00');
  });

  it('keeps nested history immutable and legacy missing child facts absent',()=>{
    const order:MfpCanonicalOrder={orderId:'O',displayNumber:'001',source:'WALK_IN',createdAt:'2026-10-05T00:00:00Z',revision:1,
      fulfillmentState:'IN_PROGRESS',effectiveTenderId:'CASH',recognizedAmountMinor:12200,outstandingAmountMinor:0,
      serviceMode:'DINE_IN',adjustments:[],items:[{lineId:'L',name:'Meal',quantity:2,unitMinor:6100,combo:'meal',
        comboSelections:[{poolId:'main',groupId:'g',subPoolId:'b',choiceId:'choice',choiceType:'PRODUCT',productId:'drink',
          optionSelections:[{optionSetId:'milk',optionIds:['soy']}]}]}]};
    const frozen=validateMfpCanonicalOrder(order);
    expect(frozen.items[0]?.comboSelections?.[0]?.optionSelections?.[0]?.optionIds).toEqual(['soy']);
    expect(Object.isFrozen(frozen.items[0]?.comboSelections?.[0]?.optionSelections?.[0]?.optionIds)).toBe(true);
    expect(renderToStaticMarkup(<MfpComboHistorySelections selections={frozen.items[0]?.comboSelections}/>)).toContain('soy');
    const invalid=JSON.parse(JSON.stringify(order));
    invalid.items[0].comboSelections[0].optionSelections[0].optionIds=['soy','soy'];
    expect(()=>validateMfpCanonicalOrder(invalid)).toThrow('MFP_ORDER_READBACK_INVALID');
    const legacy=JSON.parse(JSON.stringify(order));
    delete legacy.items[0].comboSelections[0].optionSelections;
    expect(validateMfpCanonicalOrder(legacy).items[0]?.comboSelections?.[0]).not.toHaveProperty('optionSelections');
  });
});
