import {describe,expect,it} from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const here=path.dirname(fileURLToPath(import.meta.url));
const runtimeRoot=path.resolve(here,'..');
const customer=fs.readFileSync(path.join(runtimeRoot,'runtime/customer-cloud-intake.ts'),'utf8');
const external=fs.readFileSync(path.resolve(runtimeRoot,'../../v3smt/src/external-domain.ts'),'utf8');
const keeta=fs.readFileSync(path.join(runtimeRoot,'runtime/keeta-order-intake.ts'),'utf8');
const smm=fs.readFileSync(path.join(runtimeRoot,'runtime/smm-lan-ingress.ts'),'utf8');
const ui=fs.readFileSync(path.join(runtimeRoot,'presentation/RuntimeSoldoutWorkspace.tsx'),'utf8');

describe('CAP4 remote-channel integration contract',()=>{
  it('guards Customer order admission through canonical OWN_PLATFORM capacity before formal submit',()=>{
    expect(customer).toContain("if(bridgeRow.bridgeKind==='CUSTOMER')continue");
    expect(external).toContain('assertCanonicalChannelAccepting(input.intent,await input.authority.readOperations())');
    expect(external).toContain("intent.kind==='CUSTOMER'?pool.ownPlatformAccepting:pool.thirdPartyAccepting");
    expect(external).toContain("commandType:intent.kind==='CUSTOMER'?'EXTERNAL_CUSTOMER_ORDER_ADMIT'");
  });

  it('guards Keeta canonical admission as THIRD_PARTY before local Formal Order creation',()=>{
    expect(keeta).toContain('assertCapacityChannelAdmission');
    expect(keeta).toContain("channel:'THIRD_PARTY'");
    expect(keeta.indexOf("channel:'THIRD_PARTY'")).toBeLessThan(keeta.indexOf('localRuntime.createOrder(orderInput)'));
  });

  it('does not add remote-channel threshold semantics to trusted SMM staff ingress',()=>{
    expect(smm).not.toContain('CAPACITY_CHANNEL_STOP');
    expect(smm).not.toContain('assertCapacityChannelAdmission');
  });

  it('shows first-party / third-party acceptance projection on the existing Capacity surface',()=>{
    expect(ui).toContain('自家接單');
    expect(ui).toContain('第三方接單');
    expect(ui).toContain('firstPartyAccepting');
    expect(ui).toContain('thirdPartyAccepting');
  });
});