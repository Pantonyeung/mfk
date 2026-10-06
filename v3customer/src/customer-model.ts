import type {CustomerCartLine,CustomerMenuSnapshot,CustomerProduct} from '../../v2customer/src/product-types';
import {quotePublishedCart,publishedCartRepairs} from '../../v2customer/src/local-quote';
import {customerStandalonePublishedUnitMinor,customerComboPublishedUnitMinor,selectedCustomerOptions,selectedCustomerComboIntent,configuredCustomerSelections,groupedCustomerOptions,configuredCustomerOptionFacts,validateCustomerSelections,validateCustomerComboSelection,type CustomerSelectionState,type CustomerComboSelectionState} from '../../v2customer/src/selection';

export {quotePublishedCart,publishedCartRepairs};
export type {CustomerCartLine,CustomerMenuSnapshot,CustomerProduct,CustomerSelectionState,CustomerComboSelectionState};
export const publishedMoney=(minor:number|undefined|null)=>Number.isSafeInteger(minor)&&Number(minor)>=0?`HK$${(Number(minor)/100).toFixed(2)}`:'金額待同步';

/** Local published-fact draft only; the host still quotes and writes the formal order. */
export function publishedCartLine(product:CustomerProduct,menu:CustomerMenuSnapshot,options:CustomerSelectionState,comboSelections:CustomerComboSelectionState,withCombo:boolean,quantity:number,note:string,variationId?:string):CustomerCartLine|null{
  options=configuredCustomerSelections(product,options);
  if(!product.available||!Number.isSafeInteger(quantity)||quantity<1||!validateCustomerSelections(product,options).ok)return null;
  let selections=selectedCustomerOptions(product,options);
  const variation=product.variations?.find(row=>row.variationId===variationId&&row.available);
  if((product.variationRequired&&!variation)||(variationId&&!variation))return null;
  const combo=withCombo?selectedCustomerComboIntent(product,menu,comboSelections,options):null;
  if(withCombo&&(!validateCustomerComboSelection(product,menu,comboSelections).ok||!combo))return null;
  const mainPoolId=menu.combos?.find(row=>row.comboId===combo?.comboId)?.mainPoolId;
  if(combo){const main=combo.selections.find(row=>row.poolId===mainPoolId);const facts=configuredCustomerOptionFacts(product,main?.optionSelections);if(!facts)return null;selections=facts.selections;}
  const minor=combo?customerComboPublishedUnitMinor(combo,selections,mainPoolId):customerStandalonePublishedUnitMinor(product,selections);
  if(minor===null)return null;
  return Object.freeze({lineId:crypto.randomUUID(),productId:product.productId,productName:product.name,quantity,
    selections,optionSelections:combo?Object.freeze([]):groupedCustomerOptions(product,options),createdAt:new Date().toISOString(),publishedUnitPriceMinor:minor,
    ...(variation?{selectedVariationId:variation.variationId,selectedVariationName:variation.name}:{}),
    ...(combo?{combo}:{}),...(note.trim()?{note:note.trim()}:{}),
  });
}
