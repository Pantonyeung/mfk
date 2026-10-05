import {createMfpSecurityPort} from './security-port.ts';
import {createMfpNativeSecurityAuthority} from './security-native.ts';
import {createMfpFormalBusinessNativeTransport} from './formal-business-native-transport.ts';
import {mfpCommandOutbox,mfpDeviceMetadataStore} from './state-authority.ts';
import {createMfpStoreKernelPort} from './store-kernel-port.ts';

const nativeAuthority=createMfpNativeSecurityAuthority();

const mfpFormalStoreKernel=createMfpStoreKernelPort({
  transport:createMfpFormalBusinessNativeTransport(),
  outbox:mfpCommandOutbox,
});

export const mfpSecurityPort=createMfpSecurityPort({
  storeId:'MF01',
  deviceClass:'PAD',
  metadataStore:mfpDeviceMetadataStore,
  authority:nativeAuthority,
  storeKernel:mfpFormalStoreKernel,
});
