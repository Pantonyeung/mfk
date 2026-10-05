import {expect,test,type Page} from '../../../../v3customer/node_modules/@playwright/test/index.mjs';

test('published consumer preserves one submission across reload and reads the same canonical order',async({page})=>{
  const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
  await page.addInitScript(()=>{
    const observedAt='2026-10-05T16:00:00.000Z';
    const canonicalOrder={orderId:'CANONICAL-UI5',displayCode:'D005',stage:'PREPARING',itemSummary:'Fixture Rice × 2',amountLabel:'HK$206.00',paymentStatusLabel:'到店付款',pickupCode:'4567',observedAt,readback:'CONFIRMED',timeline:[{at:observedAt,stage:'RECEIVED',label:'門店已收到'}]};
    (window as unknown as {__MFK_CUSTOMER_PRODUCT_PORT__:unknown}).__MFK_CUSTOMER_PRODUCT_PORT__={
      portId:'MFK_CUSTOMER_PORT_V1',
      async readSnapshot(){if(sessionStorage.getItem('consumer-fixture-unavailable'))throw new Error('V3_CUSTOMER_PROVIDER_NOT_BOUND');return {observedAt,store:{storeId:'MF01',storeName:'Fixture Store',channelAvailable:true,observedAt},menu:{revision:'FIXTURE-R1',observedAt,categories:[{categoryId:'FC1',name:'Fixture Category',sortOrder:1}],products:[{productId:'FP1',categoryId:'FC1',name:'Fixture Rice',description:'Published fixture',available:true,publishedUnitPriceMinor:10000,displayPriceLabel:'HK$100.00',optionGroups:[{optionGroupId:'FG1',name:'Fixture options',required:true,minSelections:1,maxSelections:1,options:[{optionId:'FO1',name:'Fixture egg',available:true,publishedAdjustmentMinor:300}]}]}]},activeOrders:sessionStorage.getItem('consumer-fixture-confirmed')?[canonicalOrder]:[],history:[]};},
      async submitOrder(intent:{submissionId:string}){const ids=JSON.parse(sessionStorage.getItem('consumer-fixture-posts')??'[]');ids.push(intent.submissionId);sessionStorage.setItem('consumer-fixture-posts',JSON.stringify(ids));return {state:'UNKNOWN',message:'提交結果未明，請查詢原本提交。'};},
      async readSubmission(submissionId:string){sessionStorage.setItem('consumer-fixture-readback',submissionId);sessionStorage.setItem('consumer-fixture-confirmed','1');return {state:'CONFIRMED',message:'Fixture host reply',orderId:canonicalOrder.orderId,displayCode:canonicalOrder.displayCode,committedAt:observedAt,totalMinor:20600};},
    };
  });
  await page.goto('/#menu');
  await expect(page.locator('[data-customer-consumer]')).toHaveAttribute('data-customer-consumer','READY');
  await page.getByRole('button',{name:/Fixture Rice/}).click();
  await expect(page.getByRole('button',{name:'加入記憶罐',exact:true})).toBeDisabled();
  await page.getByRole('radio',{name:/Fixture egg/}).click();
  await page.getByRole('button',{name:'增加數量',exact:true}).click();
  await page.getByRole('button',{name:'加入記憶罐',exact:true}).click();
  await page.locator('[data-nav-jar]').click();
  await expect(page.locator('.jar-item')).toHaveCount(1);
  await expect(page.getByText('HK$206.00',{exact:true}).first()).toBeVisible();
  await page.getByRole('button',{name:'一次過結帳',exact:true}).click();
  await page.getByLabel('稱呼',{exact:true}).fill('Fixture Customer');
  await page.getByLabel('電話',{exact:true}).fill('91234567');
  await page.getByRole('button',{name:'下一步',exact:true}).click();
  await page.getByRole('button',{name:'下一步',exact:true}).click();
  await page.getByRole('button',{name:'確認提交',exact:true}).click();
  await expect(page.getByRole('button',{name:'查詢原本提交',exact:true})).toBeVisible();
  const original=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('consumer-fixture-posts')??'[]')[0]);
  await page.evaluate(()=>sessionStorage.setItem('consumer-fixture-unavailable','1'));
  await page.reload();
  await expect(page.locator('[data-customer-consumer]')).toHaveAttribute('data-customer-consumer','ERROR');
  await expect(page.getByText('Fixture Rice × 2',{exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'查詢原本提交',exact:true})).toBeVisible();
  expect(await page.evaluate(()=>JSON.parse(sessionStorage.getItem('consumer-fixture-posts')??'[]').length)).toBe(1);
  await page.evaluate(()=>sessionStorage.removeItem('consumer-fixture-unavailable'));
  await page.getByRole('button',{name:'重試門店資料',exact:true}).click();
  await expect(page.locator('[data-customer-consumer]')).toHaveAttribute('data-customer-consumer','READY');
  await page.getByRole('button',{name:'查詢原本提交',exact:true}).click();
  await expect(page.getByText('門店回覆金額',{exact:true})).toBeVisible();
  await expect(page.getByText('HK$206.00',{exact:true})).toBeVisible();
  expect(await page.evaluate(()=>sessionStorage.getItem('consumer-fixture-readback'))).toBe(original);
  expect(await page.evaluate(()=>JSON.parse(sessionStorage.getItem('consumer-fixture-posts')??'[]').length)).toBe(1);
  await page.getByRole('button',{name:'查看訂單',exact:true}).click();
  await expect(page.getByText('D005',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'查看詳情',exact:true}).click();
  await expect(page.getByText('訂單顯示編號 D005',{exact:true})).toBeVisible();
  await expect(page.getByText('HK$206.00',{exact:true})).toBeVisible();
  await page.reload();
  await expect(page.getByText('訂單顯示編號 D005',{exact:true})).toBeVisible();
  await expect(page.getByText('HK$206.00',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'返回',exact:true}).click();
  await expect(page.getByText('D005',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'查看詳情',exact:true}).click();
  await page.evaluate(()=>scrollTo({top:0,behavior:'instant'}));
  expect(errors).toEqual([]);
  await page.screenshot({path:test.info().outputPath('customer-integration-consumer-readback.png'),fullPage:false});
});

test('unbound consumer shows unavailable retry and cannot manufacture a submission',async({page})=>{
  await page.addInitScript(()=>{(window as unknown as {__MFK_CUSTOMER_PRODUCT_PORT__:unknown}).__MFK_CUSTOMER_PRODUCT_PORT__={portId:'MFK_CUSTOMER_PORT_V1',async readSnapshot(){throw new Error('V3_CUSTOMER_PROVIDER_NOT_BOUND');}};});
  await page.goto('/');
  await expect(page.locator('[data-customer-consumer]')).toHaveAttribute('data-customer-consumer','ERROR');
  await expect(page.getByRole('button',{name:'重試門店資料',exact:true})).toBeEnabled();
  await page.getByRole('button',{name:'重試門店資料',exact:true}).click();
  await expect(page.locator('[data-customer-consumer]')).toHaveAttribute('data-customer-consumer','ERROR');
  await page.screenshot({path:test.info().outputPath('customer-integration-consumer-unavailable.png'),fullPage:false});
});

test.beforeEach(async({page})=>{
  await page.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort());
});
