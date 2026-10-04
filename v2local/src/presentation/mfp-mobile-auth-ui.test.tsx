import {describe,expect,it} from 'vitest';
import {readFileSync} from 'node:fs';

describe('MFP Mobile auth presentation boundary',()=>{
  it('uses canonical Mobile Session functions on the public surface while preserving Pad local auth',()=>{
    const source=readFileSync(new URL('./StaffAuthGate.tsx',import.meta.url),'utf8');
    for(const marker of [
      'isSmtWebAcceptance',
      'loginMfpMobile',
      'continueMfpMobile',
      'refreshMfpMobileSession',
      'logoutMfpMobile',
      'readActiveMfpMobileSession',
      'loginStaff',
      'readActiveStaffSession',
    ])expect(source).toContain(marker);
    expect(source).toContain('MFP Mobile 登入');
    expect(source).toContain('記住此裝置後，可直接按「繼續登入」');
  });

  it('blocks public browser-local checkout before either formal order mutation seam',()=>{
    const source=readFileSync(new URL('../App.tsx',import.meta.url),'utf8');
    const confirm=source.slice(source.indexOf('const confirm=async()=>{'),source.indexOf('\n  const receipt='));
    const guard=confirm.indexOf('assertMfpMobileFormalSubmitReady');
    expect(guard).toBeGreaterThan(-1);
    expect(guard).toBeLessThan(confirm.indexOf('settleDiningHold'));
    expect(guard).toBeLessThan(confirm.indexOf('localRuntime.createOrder'));
  });

  it('does not create a second browser-local cash drawer authority for MFP Mobile',()=>{
    const source=readFileSync(new URL('./CashOpeningGate.tsx',import.meta.url),'utf8');
    const component=source.slice(source.indexOf('export function CashOpeningGate'));
    expect(component).toContain('isSmtWebAcceptance()||!cashOpeningRequired()');
    expect(component.indexOf('isSmtWebAcceptance()||!cashOpeningRequired()')).toBeLessThan(component.indexOf('const confirm=()=>'));
  });
});
