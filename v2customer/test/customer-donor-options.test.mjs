import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
import ts from 'typescript';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';

// Execute the actual TypeScript consumers, including the JSX price preview.
registerHooks({
  resolve(specifier,context,next){
    try{return next(specifier,context);}catch(error){
      if(specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier)){
        try{return next(specifier+'.ts',context);}catch{return next(specifier+'.tsx',context);}
      }
      throw error;
    }
  },
  load(url,context,next){
    if(url.endsWith('.tsx'))return {format:'module',shortCircuit:true,source:ts.transpileModule(readFileSync(new URL(url),'utf8'),{
      compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022},
    }).outputText};
    return next(url,context);
  },
});

const {publishedCartLine}=await import('../../v3customer/src/customer-model.ts');
const {quotePublishedCart,publishedCartRepairs}=await import('../src/local-quote.ts');
const {buildCurrentReorderCart}=await import('../src/reorder.ts');
const {restoreCustomerComboSelectionState,selectedCustomerComboIntent,selectedCustomerOptions,
  customerComboPublishedUnitMinor,configuredCustomerSelections,restoreCustomerOptionSelectionState,validateCustomerComboSelection}=await import('../src/selection.ts');
const {customerReorderIntentFromCart}=await import('../../contracts/customer-cloud-v1.ts');
const {ProductSheet}=await import('../src/components/product-sheet-ui3.tsx');

const grouped=(size,milk=[])=>[
  {optionSetId:'SIZE',optionIds:size},
  {optionSetId:'MILK',optionIds:milk},
];
function menuFixture(){
  return {revision:'9',observedAt:'2026-10-05T18:00:00.000Z',categories:[],products:[{
    productId:'COFFEE',categoryId:'DRINK',name:'Coffee',description:'',available:true,
    publishedUnitPriceMinor:9000,comboId:'DUO',optionGroups:[
      {optionGroupId:'SIZE',name:'Size',selection:'SINGLE',required:true,minSelections:1,maxSelections:1,defaultOptionIds:['A'],options:[
        {optionId:'A',name:'Regular',available:true,publishedAdjustmentMinor:100},
        {optionId:'B',name:'Large',available:true,publishedAdjustmentMinor:200},
      ]},
      {optionGroupId:'MILK',name:'Milk',selection:'MULTI',required:false,minSelections:0,maxSelections:2,defaultOptionIds:['M'],options:[
        {optionId:'M',name:'Milk',available:true,publishedAdjustmentMinor:70},
        {optionId:'O',name:'Oat',available:true,publishedAdjustmentMinor:110},
      ]},
    ],
  }],combos:[{comboId:'DUO',name:'Duo',publishedBasePriceMinor:3000,mainPoolId:'MAIN',addonPoolIds:['ADDON']}],
  comboPools:[['MAIN','MAIN_COURSE',20,30],['ADDON','ADDON',40,50]].map(([poolId,kind,band,choice])=>({
    poolId,kind,name:poolId,addonKind:'SNACK',groups:[{groupId:'G',name:poolId,required:true,minSelections:1,maxSelections:1,
      subPools:[{subPoolId:'B',name:'Band',publishedAdjustmentMinor:band,choices:[{
        choiceId:'C',choiceType:'PRODUCT',productId:'COFFEE',label:'Coffee',available:true,publishedAdjustmentMinor:choice,
      }]}],
    }],
  }))};
}
const addon=options=>({poolId:'ADDON',groupId:'G',subPoolId:'B',choiceId:'C',
  ...(options!==undefined?{optionSelections:options}:{})});
function comboLine(menu=menuFixture()){
  return publishedCartLine(menu.products[0],menu,{SIZE:['A'],MILK:[]},[addon(grouped(['B']))],true,2,'Saved note');
}
const history=(line,price=line.publishedUnitPriceMinor)=>({
  reorderIntent:customerReorderIntentFromCart([line]),
  reorderPriceFacts:[{intentIndex:0,historicalPublishedUnitMinor:price}],
});
const reorder=(order,menu)=>buildCurrentReorderCart(order,menu,()=> 'NEW-LINE',()=> '2026-10-06T01:00:00.000Z');

test('published DRINK addon may be omitted even when legacy group metadata says required min one',()=>{
  const menu=menuFixture(),product=menu.products[0];
  menu.comboPools.find(pool=>pool.poolId==='ADDON').addonKind='DRINK';
  const result=validateCustomerComboSelection(product,menu,[]);
  assert.equal(result.ok,true);
});

test('grouped main options charge once; legacy addon-only flat options retain the old amount',()=>{
  const menu=menuFixture(),product=menu.products[0],line=comboLine(menu);
  assert.equal(customerComboPublishedUnitMinor(line.combo,line.selections),3440);
  assert.equal(customerComboPublishedUnitMinor(line.combo,line.selections,'MAIN'),3440);
  assert.equal(quotePublishedCart([line],menu).totalMinor,6880);
  const flat=selectedCustomerOptions(product,{SIZE:['A']});
  const legacy=selectedCustomerComboIntent(product,menu,[addon()]);
  assert.equal(customerComboPublishedUnitMinor(legacy,flat),3190);
  assert.equal(customerComboPublishedUnitMinor(legacy,flat,'MAIN'),3190);
  assert.equal(legacy.selections.length,1);
  assert.equal(legacy.selections[0].optionSelections,undefined);
});

test('editing restored main options updates their grouped intent without replacing addon choices',()=>{
  const menu=menuFixture(),product=menu.products[0],line=comboLine(menu),before=JSON.stringify(line);
  const state=restoreCustomerComboSelectionState(line.combo);
  const edited=selectedCustomerComboIntent(product,menu,state,{SIZE:['B'],MILK:[]});
  assert.deepEqual(edited.selections[0].optionSelections,grouped(['B']));
  assert.deepEqual(edited.selections[1].optionSelections,grouped(['B']));
  assert.equal(customerComboPublishedUnitMinor(edited,selectedCustomerOptions(product,{SIZE:['B']}),'MAIN'),3540);
  assert.equal(JSON.stringify(line),before);
  assert.ok(Object.isFrozen(state[1].optionSelections[1].optionIds));
});

test('reorder preserves full child tuples and explicit clears after configured defaults change',()=>{
  const menu=menuFixture(),line=comboLine(menu),order=history(line),before=JSON.stringify(order);
  const changed=structuredClone(menu);
  changed.products[0].optionGroups[0].defaultOptionIds=['B'];
  changed.products[0].optionGroups[1].defaultOptionIds=['O'];
  const copied=reorder(order,changed),current=copied.cart[0];
  assert.deepEqual(current.combo.selections,line.combo.selections);
  assert.deepEqual(current.optionSelections,[]);
  assert.equal(current.publishedUnitPriceMinor,3440);
  assert.equal(current.quantity,2);
  assert.equal(current.note,'Saved note');
  assert.equal(current.lineId,'NEW-LINE');
  assert.notEqual(current.lineId,line.lineId);
  assert.deepEqual(copied.issues,[]);
  assert.deepEqual(publishedCartRepairs(copied.cart,changed),[]);
  assert.equal(quotePublishedCart(copied.cart,changed).totalMinor,6880);
  assert.equal(JSON.stringify(order),before);
});

test('ordinary grouped reorder and edit restoration retain optional clears rather than new defaults',()=>{
  const menu=menuFixture(),line=publishedCartLine(menu.products[0],menu,{SIZE:['A'],MILK:[]},[],false,2,'');
  const changed=structuredClone(menu);changed.products[0].optionGroups[1].defaultOptionIds=['O'];
  const copied=reorder(history(line),changed);
  assert.deepEqual(copied.cart[0].optionSelections,grouped(['A']));
  assert.equal(copied.cart[0].publishedUnitPriceMinor,9100);
  assert.equal(quotePublishedCart(copied.cart,changed).totalMinor,18200);
  assert.deepEqual(copied.issues,[]);
  const restored=configuredCustomerSelections(changed.products[0],restoreCustomerOptionSelectionState(copied.cart[0].optionSelections));
  assert.deepEqual(restored,{SIZE:['A'],MILK:[]});
});

test('an ordinary explicit clear also removes stale flat display selections',()=>{
  const menu=menuFixture(),product=menu.products[0];
  product.optionGroups=product.optionGroups.slice(1);
  const line={lineId:'OLD',productId:'COFFEE',productName:'Coffee',quantity:1,
    selections:selectedCustomerOptions(product,{MILK:['M']}),optionSelections:[{optionSetId:'MILK',optionIds:[]}],
    publishedUnitPriceMinor:9000};
  const copied=reorder(history(line),menu);
  assert.deepEqual(copied.cart[0].selections,[]);
  assert.deepEqual(copied.cart[0].optionSelections,[{optionSetId:'MILK',optionIds:[]}]);
  assert.equal(copied.cart[0].publishedUnitPriceMinor,9000);
  assert.deepEqual(copied.issues,[]);
});

test('whole-child empty groups apply defaults while an explicit per-set empty overrides them',()=>{
  const menu=menuFixture(),product=menu.products[0];
  const defaulted=selectedCustomerComboIntent(product,menu,[addon([])],{SIZE:['A'],MILK:[]});
  assert.deepEqual(defaulted.selections[1].optionSelections,grouped(['A'],['M']));
  assert.equal(customerComboPublishedUnitMinor(defaulted,[],'MAIN'),3410);
  const cleared=selectedCustomerComboIntent(product,menu,[addon(grouped(['B']))],{SIZE:['A'],MILK:[]});
  assert.deepEqual(cleared.selections[1].optionSelections,grouped(['B']));
  assert.equal(customerComboPublishedUnitMinor(cleared,[],'MAIN'),3440);
});

test('unavailable child option and changed product binding require repair without inventing a price',()=>{
  const menu=menuFixture(),order=history(comboLine(menu));
  const unavailable=structuredClone(menu);unavailable.products[0].optionGroups[0].options[1].available=false;
  const invalidOption=reorder(order,unavailable);
  assert.equal(invalidOption.issues.length,1);
  assert.equal(invalidOption.cart[0].publishedUnitPriceMinor,undefined);
  const changedIntent=structuredClone(order);changedIntent.reorderIntent[0].combo.selections[1].productId='OTHER';
  const invalidProduct=reorder(changedIntent,menu);
  assert.equal(invalidProduct.issues.length,1);
  assert.equal(invalidProduct.cart[0].publishedUnitPriceMinor,undefined);
});

test('a genuine published price change still creates a reorder confirmation issue',()=>{
  const menu=menuFixture(),order=history(comboLine(menu)),changed=structuredClone(menu);
  changed.combos[0].publishedBasePriceMinor+=50;
  const copied=reorder(order,changed);
  assert.equal(copied.cart[0].publishedUnitPriceMinor,3490);
  assert.equal(copied.issues.length,1);
  assert.ok(copied.cart[0].attention);
});

test('legacy reorder preserves absent grouped fields and the original flat price',()=>{
  const menu=menuFixture(),product=menu.products[0];
  const line={lineId:'OLD',productId:'COFFEE',productName:'Coffee',quantity:3,note:'Legacy note',
    selections:selectedCustomerOptions(product,{SIZE:['A']}),
    combo:selectedCustomerComboIntent(product,menu,[addon()]),publishedUnitPriceMinor:3190};
  const copied=reorder(history(line),menu),current=copied.cart[0];
  assert.equal(current.publishedUnitPriceMinor,3190);
  assert.equal(current.optionSelections,undefined);
  assert.equal(current.combo.selections[0].optionSelections,undefined);
  assert.equal(current.quantity,3);
  assert.equal(current.note,line.note);
  assert.deepEqual(copied.issues,[]);
});

test('actual V2 product sheet previews grouped edit totals and changed main options once',()=>{
  const menu=menuFixture(),line=comboLine(menu),noop=()=>{};
  const props={product:menu.products[0],menu,selections:{SIZE:['A'],MILK:[]},comboEnabled:true,
    comboSelections:restoreCustomerComboSelectionState(line.combo),selectedVariationId:null,quantity:2,
    note:line.note,editing:true,recommendations:[],origin:null,setVariation:noop,setComboEnabled:noop,
    clearCombo:noop,setQuantity:noop,setNote:noop,toggle:noop,toggleCombo:noop,onClose:noop,onAdd:noop};
  const render=overrides=>renderToStaticMarkup(React.createElement(ProductSheet,{...props,...overrides}));
  assert.match(render({}),/<strong>HK\$68\.80<\/strong>/);
  assert.match(render({selections:{SIZE:['B'],MILK:[]}}),/<strong>HK\$70\.80<\/strong>/);
  assert.match(render({comboSelections:[addon()]}),/<strong>HK\$63\.80<\/strong>/);
});
