import {createCloudCustomerRuntimePort} from '../../v2customer/src/cloud-runtime';
import type {CustomerRuntimePort} from '../../v2customer/src/product-types';

declare global {interface Window {__MFK_CUSTOMER_PRODUCT_PORT__?:CustomerRuntimePort;}}

/** Existing consumer contract/injection only. The legacy cloud quote is not adopted. */
export function resolveCustomerConsumerPort():CustomerRuntimePort{
  const port=typeof window!=='undefined'&&window.__MFK_CUSTOMER_PRODUCT_PORT__?.portId==='MFK_CUSTOMER_PORT_V1'
    ?window.__MFK_CUSTOMER_PRODUCT_PORT__:createCloudCustomerRuntimePort();
  return Object.freeze({portId:port.portId,
    readSnapshot:()=>port.readSnapshot(),
    ...(port.submitOrder?{submitOrder:port.submitOrder.bind(port)}:{}),
    ...(port.readSubmission?{readSubmission:port.readSubmission.bind(port)}:{}),
    ...(port.uploadPaymentEvidence?{uploadPaymentEvidence:port.uploadPaymentEvidence.bind(port)}:{}),
  });
}
