import {root} from '../source-root.mjs';
import {outputPath} from './output-path.mjs';
const {expect,test}=await import(new URL('v3customer/node_modules/@playwright/test/index.mjs',root));
import {writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
// Run actual TS source through the same Node runtime as the unchanged reviewer harness.
// This keeps Playwright's CJS/ESM transform from changing the source-loading semantics.
const invoke=(mode,payload)=>JSON.parse(execFileSync('node',[fileURLToPath(new URL('worker2-combined-source.mjs',import.meta.url)),mode],{input:JSON.stringify(payload),encoding:'utf8'}));
const producers=new Map(['v2admin','v3admin'].map(name=>[name,(input,orders=[])=>invoke('project',{name,input,orders})]));
function input(){return {storeId:'MF01',revision:1,snapshot:{catalog:{
  categories:[{id:'FOOD',name:'Food',active:true,position:1}],
  products:[{id:'P1',categoryId:'FOOD',name:'Published Rice',description:'Rice meal',basePrice:'100.00',active:true,modifierGroupIds:['SIZE','OPTIONAL']}],
  combos:[{id:'COMBO',name:'Combo Pack',basePrice:'40.00',active:true,mainPoolId:'MAIN',addonPoolIds:['ADDON']}],
  comboPools:[['MAIN','Main','MAIN_COURSE','Main course','1.00','0.50'],['ADDON','Addon','ADDON','Food choice','3.00','0.25']].map(([id,name,kind,groupName,band,price])=>({id,name,kind,addonKind:'SNACK',groups:[{id:'G',name:groupName,required:true,min:1,max:1,bands:[{id:'B',name:'Band',priceAdjustment:band,active:true}],choices:[{id:'C',choiceType:'PRODUCT',productId:'P1',label:'Published Rice',bandId:'B',priceAdjustment:price,active:true}]}]})),
},optionCenter:{sets:[
  {id:'SIZE',name:'Size',selection:'SINGLE',required:true,min:1,max:2,active:true,options:[{id:'NORMAL',name:'Normal',priceAdjustment:'2.00',active:true},{id:'ALT',name:'Alternative',priceAdjustment:'5.00',active:true}]},
  {id:'OPTIONAL',name:'Extras',selection:'MULTI',required:false,min:0,max:2,active:true,options:[{id:'EXTRA',name:'Extra',priceAdjustment:'1.00',active:true},{id:'SECOND',name:'Second Extra',priceAdjustment:'2.00',active:true},{id:'THIRD',name:'Third Extra',priceAdjustment:'3.00',active:true}]},
],productLinks:[{productId:'P1',setId:'SIZE',defaultOptionIds:['NORMAL']},{productId:'P1',setId:'OPTIONAL',defaultOptionIds:[]}]},storeSettings:{storeName:'Fixture Store'},customerChannelPolicy:{enabled:true}}};}
const groups=size=>[{optionSetId:'SIZE',optionIds:[size]},{optionSetId:'OPTIONAL',optionIds:[]}];
for(const viewport of [{width:390,height:844,label:'mobile'},{width:1280,height:900,label:'desktop'}])test(viewport.label+' actual producer to child UI, saved cart, both history projections, reorder and reload',async({page})=>{
  await page.setViewportSize(viewport);
  const source=input(),before=JSON.stringify(source),snapshot=producers.get('v3admin')(source);
  expect(JSON.stringify(source)).toBe(before);
  expect(snapshot.menu.products[0].comboId).toBe('COMBO');
  for(const project of producers.values())expect(project(source).menu.products[0].optionGroups.map(g=>g.defaultOptionIds)).toEqual([['NORMAL'],[]]);
  const health={pageErrors:[],console:[],posts:[]};
  page.on('pageerror',error=>health.pageErrors.push(error.message));
  page.on('console',message=>{if(message.type()==='error'||message.type()==='warning')health.console.push({text:message.text(),url:message.location().url});});
  page.on('request',request=>{if(request.method()==='POST')health.posts.push(request.url());});
  await page.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort());
  await page.addInitScript(snapshot=>{window.__MFK_CUSTOMER_PRODUCT_PORT__={portId:'MFK_CUSTOMER_PORT_V1',async readSnapshot(){return snapshot;}};},snapshot);
  await page.goto('/#menu');
  await expect(page.locator('[data-customer-consumer]')).toHaveAttribute('data-customer-consumer','READY');
  await page.getByRole('button',{name:/Published Rice/}).click();
  await page.getByRole('radio',{name:/Combo Pack/}).click();
  await expect(page.locator('.sticky-action button')).toBeDisabled();
  await page.getByRole('group',{name:'Food choice',exact:true}).getByRole('checkbox',{name:/Published Rice/}).click();
  const child=page.locator('[data-customer-child-options]'),main=page.getByRole('region',{name:'主餐：Published Rice',exact:true});
  await expect(child.getByRole('radio',{name:/Normal/})).toHaveAttribute('aria-checked','true');
  await child.getByRole('radio',{name:/Alternative/}).click();
  await expect(main.getByRole('radio',{name:/Normal/})).toHaveAttribute('aria-checked','true');
  // Exercise the newly repaired main control against the actual published SINGLE/max2 fixture.
  await main.getByRole('radio',{name:/Alternative/}).click();
  await expect(main.getByRole('radio',{name:/Normal/})).toHaveAttribute('aria-checked','false');
  await main.getByRole('radio',{name:/Normal/}).click();
  await expect(main.getByRole('radio',{name:/Alternative/})).toHaveAttribute('aria-checked','false');
  const extras=child.getByRole('group',{name:'Extras',exact:true});
  await extras.getByRole('checkbox',{name:/^Extra/}).click();
  await extras.getByRole('checkbox',{name:/Second Extra/}).click();
  await expect(extras.getByRole('checkbox',{name:/Third Extra/})).toBeDisabled();
  await child.getByRole('button',{name:'清除Extras選擇',exact:true}).click();
  await expect(extras.getByRole('checkbox',{name:/^Extra/})).toHaveAttribute('aria-checked','false');
  await child.getByRole('button',{name:'清除Size選擇',exact:true}).click();
  await expect(page.locator('.sticky-action button')).toBeDisabled();
  await child.getByRole('radio',{name:/Alternative/}).click();
  await page.getByRole('button',{name:'增加數量',exact:true}).click();
  await expect(page.locator('.sticky-action')).toContainText('HK$103.50');
  await child.evaluate(element=>window.scrollTo({top:scrollY+element.getBoundingClientRect().top-220,behavior:'instant'}));
  await page.screenshot({path:outputPath('worker2-combined-'+viewport.label+'.png')});
  await page.locator('.sticky-action button').click();
  await page.locator('[data-nav-jar]').click();
  await expect(page.locator('.jar-item')).toHaveCount(1);
  const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('mfk:customer:workspace:v1')).cart[0]);
  expect(saved.quantity).toBe(2);expect(saved.publishedUnitPriceMinor).toBe(5175);expect(saved.optionSelections).toEqual([]);
  expect(saved.combo.selections.map(row=>[row.poolId,row.groupId,row.subPoolId,row.choiceId,row.productId])).toEqual([['MAIN','G','B','C','P1'],['ADDON','G','B','C','P1']]);
  expect(saved.combo.selections.map(row=>row.optionSelections)).toEqual([groups('NORMAL'),groups('ALT')]);
  const captured={orderId:'SYNTHETIC-HISTORY',display:'H001',createdAt:'2026-10-05T18:00:00.000Z',updatedAt:'2026-10-05T18:00:00.000Z',completedAt:'2026-10-05T18:00:00.000Z',fulfillmentLabel:'已完成',handoverState:'COMPLETED',totalMinor:10350,items:[{id:'CAPTURED',name:'Captured published rice',qty:2,unitMinor:5175}],customerReorderIntent:invoke('intent',{cart:[saved]}),customerReorderHistoryPriceFacts:[{intentIndex:0,historicalPublishedUnitMinor:5175}]};
  const changed=input();changed.revision=2;changed.snapshot.optionCenter.productLinks[0].defaultOptionIds=['ALT'];changed.snapshot.optionCenter.productLinks[1].defaultOptionIds=['EXTRA'];
  const changedMenu=producers.get('v3admin')(changed).menu;
  const results=[];let reordered;
  for(const [name,project] of producers){
    const orderBefore=JSON.stringify(captured),history=project(source,[captured]).history[0];
    expect(JSON.stringify(captured)).toBe(orderBefore);expect(history.reorderEligible).toBe(true);
    expect(history.reorderIntent[0].optionSelections).toEqual([]);
    expect(history.reorderIntent[0].combo.selections.map(row=>row.optionSelections)).toEqual([groups('NORMAL'),groups('ALT')]);
    expect(history.amountLabel).toBe('HK$103.50');expect(history.historicalLines[0].historicalUnitLabel).toBe('HK$51.75');expect(history.historicalLines[0].historicalLineTotalLabel).toBe('HK$103.50');
    reordered=invoke('reorder',{history,menu:changedMenu,lineId:'REORDER-'+viewport.label});
    expect(reordered.issues).toEqual([]);expect(reordered.cart[0].publishedUnitPriceMinor).toBe(5175);expect(reordered.cart[0].quantity).toBe(2);
    expect(reordered.cart[0].combo.selections.map(row=>row.optionSelections)).toEqual([groups('NORMAL'),groups('ALT')]);
    results.push({producer:name,history,reordered});
  }
  // The existing V3 Jar has no reorder button; exercise the actual donor helper at this boundary.
  // Persist its result into the same existing durable workspace, then render and reload it in V3.
  const persistenceUrl='/@fs/'+fileURLToPath(new URL('v2customer/src/persistence.ts',root)).replaceAll('\\','/');
  await page.evaluate(async([cart,url])=>{const {readCustomerLocalWorkspace,writeCustomerLocalWorkspace}=await import(url);writeCustomerLocalWorkspace({...readCustomerLocalWorkspace(),cart});},[reordered.cart,persistenceUrl]);
  await page.reload();await expect(page.locator('.jar-item')).toContainText('HK$103.50');
  await expect(page.locator('[data-customer-consumer]')).toHaveAttribute('data-customer-consumer','READY');
  expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('mfk:customer:workspace:v1')).cart)).toEqual(reordered.cart);
  await page.screenshot({path:outputPath('worker2-combined-'+viewport.label+'-reorder-jar.png')});
  await expect(page).toHaveTitle('磨飯｜Customer V3 Long Home Preview');await expect(page.locator('.app-screen')).toBeVisible();await expect(page.locator('vite-error-overlay')).toHaveCount(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);expect(health.pageErrors).toEqual([]);expect(health.posts).toEqual([]);
  const blockedArtwork='https://cdn.creativeclaw.co/u/6ad84d58/images/6c117fc9-a78a-44ab-a781-aa94fad1f34c.png';
  expect(health.console.filter(entry=>!(entry.url===blockedArtwork&&entry.text==='Failed to load resource: net::ERR_FAILED'))).toEqual([]);
  writeFileSync(outputPath('worker2-combined-'+viewport.label+'-journey.json'),JSON.stringify({saved,results,health},null,2));
});
