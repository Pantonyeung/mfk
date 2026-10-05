import {describe,expect,it,vi} from 'vitest';
import {AdminSyncStore} from '../worker.ts';

describe('Admin cookie read authority',()=>{
  it('accepts a canonical HttpOnly-cookie session without a legacy browser token header',async()=>{
    const store=new AdminSyncStore({storage:{get:vi.fn()}} as never,{});
    const readSession=vi.spyOn(store,'readAdminBrowserSession').mockResolvedValue({
      staffId:'owner-1',loginId:'owner',displayName:'Owner',role:'OWNER',scope:'STORE',permissions:[],
      deviceId:'admin-browser-1',createdAt:'2026-10-05T00:00:00.000Z',expiresAt:'2026-10-06T00:00:00.000Z',lastSeenAt:'2026-10-05T00:00:01.000Z',
    });
    const request=new Request('https://internal/authorize-admin',{
      headers:{
        origin:'https://admin.morefunos.com',
        'sec-fetch-site':'same-origin',
        cookie:'__Host-mfk_session=opaque-cookie-value',
      },
    });

    await expect(store.authorizeAdminRead(request)).resolves.toBe(true);
    expect(readSession).toHaveBeenCalledOnce();
    expect(request.headers.get('x-mfk-admin-session')).toBeNull();
    expect(request.headers.get('x-mfk-admin-publish-key')).toBeNull();
  });

  it('rejects a foreign origin before consulting any session credential',async()=>{
    const store=new AdminSyncStore({storage:{get:vi.fn()}} as never,{});
    const readSession=vi.spyOn(store,'readAdminBrowserSession').mockResolvedValue({} as never);
    const request=new Request('https://internal/authorize-admin',{
      headers:{origin:'https://evil.example','sec-fetch-site':'cross-site',cookie:'__Host-mfk_session=opaque-cookie-value'},
    });

    await expect(store.authorizeAdminRead(request)).resolves.toBe(false);
    expect(readSession).not.toHaveBeenCalled();
  });
});
