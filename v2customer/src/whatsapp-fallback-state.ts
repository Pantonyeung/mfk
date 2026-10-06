import {readCustomerLocalWorkspace} from './persistence.ts';
import type {CustomerPendingIntent} from './product-types.ts';

export function markWhatsAppFallback(intent:CustomerPendingIntent,at=new Date().toISOString()):CustomerPendingIntent{
  return Object.freeze({
    ...intent,
    state:'WHATSAPP' as const,
    updatedAt:at,
    lastMessage:'已轉用 WhatsApp 提交；呢張訂單唔會再由系統正式重送。',
  });
}

export function shouldApplyFormalResult(intent:CustomerPendingIntent):boolean{
  return intent.state!=='WHATSAPP';
}

export function readDurableCustomerIntent(submissionId:string):CustomerPendingIntent|undefined{
  return readCustomerLocalWorkspace().pendingIntents.find(item=>item.submissionId===submissionId);
}

export function shouldApplyDurableFormalResult(submissionId:string):boolean{
  const latest=readDurableCustomerIntent(submissionId);
  return !latest||shouldApplyFormalResult(latest);
}
