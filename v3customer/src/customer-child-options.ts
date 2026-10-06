import type {CustomerOptionGroup,CustomerProduct} from '../../v2customer/src/product-types';
import {
  configuredCustomerSelections,groupedCustomerOptions,restoreCustomerOptionSelectionState,toggleCustomerSelection,
  type CustomerComboDraftSelection,type CustomerComboSelectionState,type CustomerSelectionState,
} from '../../v2customer/src/selection';

type ChildKey=Pick<CustomerComboDraftSelection,'poolId'|'groupId'|'subPoolId'|'choiceId'>;
const sameChild=(a:ChildKey,b:ChildKey)=>a.poolId===b.poolId&&a.groupId===b.groupId&&a.subPoolId===b.subPoolId&&a.choiceId===b.choiceId;

export const customerChildOptionIsSingle=(group:CustomerOptionGroup)=>group.selection==='SINGLE'||(group.selection===undefined&&group.maxSelections===1);

/** An empty child group list still means omitted sets; per-set [] remains explicit. */
export function customerChildOptionState(product:CustomerProduct,selection:CustomerComboDraftSelection):CustomerSelectionState{
  return configuredCustomerSelections(product,restoreCustomerOptionSelectionState(selection.optionSelections??[]));
}

function changeChildOptions(state:CustomerComboSelectionState,product:CustomerProduct,key:ChildKey,groupId:string,change:(options:CustomerSelectionState,group:CustomerOptionGroup)=>CustomerSelectionState):CustomerComboSelectionState{
  const selection=state.find(row=>sameChild(row,key));
  const group=product.optionGroups.find(row=>row.optionGroupId===groupId);
  if(!selection||!group)return state;
  const options=customerChildOptionState(product,selection);
  const next=change(options,group);
  if(next===options)return state;
  return Object.freeze(state.map(row=>sameChild(row,key)?Object.freeze({
    ...row,productId:product.productId,optionSelections:groupedCustomerOptions(product,next),
  }):row));
}

export function toggleCustomerChildOption(state:CustomerComboSelectionState,product:CustomerProduct,key:ChildKey,groupId:string,optionId:string):CustomerComboSelectionState{
  return changeChildOptions(state,product,key,groupId,(options,group)=>{
    const selected=options[groupId]??[];
    if(!customerChildOptionIsSingle(group)&&!selected.includes(optionId)&&selected.length>=group.maxSelections)return options;
    const control=customerChildOptionIsSingle(group)?{...group,maxSelections:Math.min(1,group.maxSelections)}:group;
    return toggleCustomerSelection(options,control,optionId);
  });
}

export function clearCustomerChildOptionGroup(state:CustomerComboSelectionState,product:CustomerProduct,key:ChildKey,groupId:string):CustomerComboSelectionState{
  return changeChildOptions(state,product,key,groupId,options=>Object.freeze({...options,[groupId]:Object.freeze([])}));
}
