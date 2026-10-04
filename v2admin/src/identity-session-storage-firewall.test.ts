import {readFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {describe,expect,it} from 'vitest';
import {verifyStaffPin} from '../../contracts/staff-auth-v1.ts';
import {extractStoredAdminStaffCredentials,sealAdminStaffDrafts,type AdminStaffDraft} from './admin-staff-credential-draft.ts';

const repoRoot=join(dirname(fileURLToPath(import.meta.url)),'..','..');
const read=(path:string)=>readFileSync(join(repoRoot,path),'utf8');

const identityClientFiles=Object.freeze([
  'v2admin/src/admin-browser-session.ts',
  'v2admin/src/AdminCanonicalBootstrap.tsx',
  'v2admin/src/PolicyWorkspaces.tsx',
  'v2admin/src/admin-staff-credential-draft.ts',
  'v2owner/src/cloud-runtime.ts',
  'v2owner/src/App.tsx',
  'v2owner/src/persistence.ts',
  'v2local/src/runtime/mfp-mobile-session.ts',
  'v2local/src/App.tsx',
  'v2customer/src/customer-ui10.tsx',
  'v2customer/src/components/customer-views.tsx',
  'v2customer/src/persistence.ts',
  'v2customer/src/cloud-runtime.ts',
]);

function expectNoCredentialSink(path:string){
  const source=read(path);
  const credential=/\b(?:sessionToken|rememberedCredential|password|proofHex|rawPin|cleanPin|pinInputs?|cookieValue)\b/i;
  for(const [index,line] of source.split(/\r?\n/).entries()){
    const location=path+':'+(index+1);
    if(/(?:localStorage|sessionStorage)\s*\.\s*setItem\s*\(/.test(line)||/\bindexedDB\b/.test(line)){
      expect(credential.test(line),location+' persisted a client-readable credential').toBe(false);
    }
    if(/console\.(?:log|info|warn|error|debug)\s*\(/.test(line)){
      expect(credential.test(line),location+' logged a credential').toBe(false);
    }
    expect(/[?&](?:token|sessionToken|password|pin|proof|credential)=/i.test(line),location+' placed a credential in a URL').toBe(false);
  }
  expect(source,path+' retained the legacy Admin session header').not.toContain('x-mfk-admin-session');
  expect(source,path+' retained the legacy Owner session header').not.toContain('x-mfk-owner-session');
}

describe('MFK identity-session browser credential firewall',()=>{
  it('keeps Admin staff PIN input ephemeral instead of auto-persisting it with staff drafts',()=>{
    const source=read('v2admin/src/PolicyWorkspaces.tsx');

    expect(source).not.toContain("usePersistentAdminState<StaffDraft[]>('staff.v1'");
    expect(source).not.toMatch(/onChange=\{event=>patch\(row\.id,\{pin:/);
    expect(source).toContain('sealAdminStaffDrafts');
    expect(source).toContain('pinInputs');
  });

  it('purges a legacy persisted PIN and seals it as a non-reversible verifier',async()=>{
    const legacy:AdminStaffDraft={
      id:'staff-1',loginId:'1111',name:'店員一',role:'STAFF',pin:'2468',scope:'STORE',
      adminLogin:false,active:true,permissions:['ORDER_REVIEW'],
    };

    const extracted=extractStoredAdminStaffCredentials([legacy]);
    expect(JSON.stringify(extracted.rows)).not.toContain('2468');
    expect(extracted.pendingPins).toEqual({'staff-1':'2468'});

    const sealed=await sealAdminStaffDrafts(extracted.rows,extracted.pendingPins);
    expect(sealed[0]?.pin).toBe('');
    expect(sealed[0]?.pinVerifier).toBeTruthy();
    expect(JSON.stringify(sealed)).not.toContain('2468');
    expect(await verifyStaffPin('2468',sealed[0]!.pinVerifier!)).toBe(true);
  });

  it('keeps formal credentials out of browser storage, URL query parameters, and logs across Web clients',()=>{
    for(const path of identityClientFiles)expectNoCredentialSink(path);

    const ownerPersistence=read('v2owner/src/persistence.ts');
    const customerPersistence=read('v2customer/src/persistence.ts');
    expect(ownerPersistence).not.toMatch(/readonly\s+(?:sessionToken|password|pin|proof|credential)\s*:/i);
    expect(customerPersistence).not.toMatch(/readonly\s+(?:sessionToken|password|pin|proof|credential)\s*:/i);
  });

  it('keeps Customer member login NOT_WIRED while Guest ordering remains independent',()=>{
    const account=read('v2customer/src/customer-ui10.tsx');
    const member=read('v2customer/src/components/customer-views.tsx');
    const runtime=read('v2customer/src/cloud-runtime.ts');

    expect(account).toContain("disabled>{activated?'登入服務暫未連接':'啟用服務暫未連接'}</button>");
    expect(account).toContain('目前未有已證明嘅會員憑證建立／驗證介面');
    expect(member).toContain('帳戶啟用服務尚未連接');
    expect(runtime).toContain('submitOrder(intent:CustomerPendingIntent)');
    expect(runtime).not.toContain('/api/customer/auth/');
  });

  it('keeps a manual browser acceptance pack for every required lifecycle and browser',()=>{
    const acceptance=read('docs/implementation/MFK_IDENTITY_SESSION_R1_ACCEPTANCE.md');
    for(const browser of['Safari (macOS)','iPhone Safari','Chrome'])expect(acceptance).toContain(browser);
    for(const lifecycle of['LOGIN','CONTINUE','RELOAD','SECOND_TAB','BACKGROUND_FOREGROUND','LOGOUT','FORGET_DEVICE']){
      expect(acceptance).toContain(lifecycle);
    }
    expect(acceptance).toContain('CUSTOMER_MEMBER_NOT_WIRED');
    expect(acceptance).toContain('CUSTOMER_GUEST_FLOW');
    expect(acceptance).toContain('NOT_RUN');
  });
});
