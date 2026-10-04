import {useEffect,useState,type ReactNode} from 'react';
import {useQuery} from '@tanstack/react-query';
import {readActiveAdminRelease} from './admin-local-store.ts';
import {readAdminSyncStatus,installAdminSyncAutoFlush,reconcileAdminSyncStatusFromCanonical} from './admin-sync-client.ts';
import {installAdminProjectionLiveRead} from './admin-projection-client.ts';
import {
  continueAdminBrowser,
  hydrateAdminFromCanonical,
  loginAdminBrowser,
  logoutAdminBrowser,
  readRememberedAdminDevice,
  refreshAdminBrowserSession,
  type AdminBrowserSession,
  type RememberedAdminDevice,
} from './admin-browser-session.ts';
import {adminCanonicalPublisherQueryOptions,adminCanonicalSessionQueryOptions,adminQueryClient} from './admin-query-client.ts';

type BootstrapState='CHECKING'|'LOGIN'|'CONTINUE'|'READY'|'ERROR';
type CanonicalReadMode='SESSION'|'PUBLISHER'|null;

export function adminCanonicalHydrationRequired(
  local:{version:number;createdAt:string;fingerprint:string}|null,
  active:{revision:number;publishedAt:string;adminFingerprint:string;fingerprint:string},
  sync:{state:string;fingerprint?:string;cloudPublishedAt?:string},
){
  if(!local)return true;
  if(sync.state==='ERROR')return true;
  if(local.createdAt!==active.publishedAt)return true;
  if(local.fingerprint!==active.adminFingerprint)return true;
  if(sync.fingerprint&&sync.fingerprint!==active.fingerprint)return true;
  if(sync.cloudPublishedAt&&sync.cloudPublishedAt!==active.publishedAt)return true;
  return false;
}

export function AdminCanonicalBootstrap({children}:{children:ReactNode}){
  const [state,setState]=useState<BootstrapState>('CHECKING');
  const [loginId,setLoginId]=useState('');
  const [pin,setPin]=useState('');
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  const [rememberDevice,setRememberDevice]=useState(true);
  const [session,setSession]=useState<AdminBrowserSession|null>(null);
  const [remembered,setRemembered]=useState<RememberedAdminDevice|null>(null);
  const [canonicalMode,setCanonicalMode]=useState<CanonicalReadMode>(null);

  const canonicalQuery=useQuery({
    ...(canonicalMode==='SESSION'?adminCanonicalSessionQueryOptions():adminCanonicalPublisherQueryOptions()),
    enabled:state==='READY'&&canonicalMode!==null,
  });

  const activate=(mode:Exclude<CanonicalReadMode,null>,nextSession:AdminBrowserSession|null=null)=>{
    setCanonicalMode(mode);
    setSession(nextSession);
    installAdminSyncAutoFlush();
    installAdminProjectionLiveRead();
    setState('READY');
  };

  useEffect(()=>{
    const active=canonicalQuery.data;
    if(state!=='READY'||!active)return;
    const local=readActiveAdminRelease();
    const sync=readAdminSyncStatus();
    if(adminCanonicalHydrationRequired(local,active,sync))hydrateAdminFromCanonical(active);
    reconcileAdminSyncStatusFromCanonical(active);
  },[canonicalQuery.data,canonicalQuery.dataUpdatedAt,state]);

  useEffect(()=>{
    let cancelled=false;
    void(async()=>{
      const local=readActiveAdminRelease();
      const sync=readAdminSyncStatus();
      try{
        const session=await refreshAdminBrowserSession();
        if(cancelled)return;
        if(session){
          const active=await adminQueryClient.fetchQuery(adminCanonicalSessionQueryOptions());
          if(cancelled)return;
          if(adminCanonicalHydrationRequired(local,active,sync))hydrateAdminFromCanonical(active);
          reconcileAdminSyncStatusFromCanonical(active);
          activate('SESSION',session);
          return;
        }

        const rememberedDevice=await readRememberedAdminDevice();
        if(cancelled)return;
        if(rememberedDevice){
          setRemembered(rememberedDevice);
          setMessage('已確認這部裝置，可以由 '+rememberedDevice.displayName+' 繼續登入。');
          setState('CONTINUE');
          return;
        }

        const publisherActive=await adminQueryClient.fetchQuery(adminCanonicalPublisherQueryOptions()).catch(()=>null);
        if(cancelled)return;
        if(publisherActive){
          if(adminCanonicalHydrationRequired(local,publisherActive,sync))hydrateAdminFromCanonical(publisherActive);
          reconcileAdminSyncStatusFromCanonical(publisherActive);
          activate('PUBLISHER');
          return;
        }

        setState('LOGIN');
        setMessage(local?'呢個瀏覽器嘅本機設定未能同雲端 Canonical Admin 對上，請重新驗證身份。':'呢個瀏覽器未有 Canonical Admin 設定，請先驗證身份並讀取雲端版本。');
      }catch{
        if(cancelled)return;
        setState('ERROR');
        setMessage('暫時未能確認正式登入狀態。系統未有使用舊資料作登入依據，請檢查網絡後重試。');
      }
    })();
    return()=>{cancelled=true};
  },[]);

  const connect=async()=>{
    if(busy)return;
    setBusy(true);setMessage('正在驗證並讀取 Canonical Admin…');
    try{
      const nextSession=await loginAdminBrowser(loginId,pin,rememberDevice);
      const active=await adminQueryClient.fetchQuery(adminCanonicalSessionQueryOptions());
      hydrateAdminFromCanonical(active);
      reconcileAdminSyncStatusFromCanonical(active);
      setPin('');
      setRemembered(null);
      activate('SESSION',nextSession);
    }catch(error){
      setState('LOGIN');
      setMessage(error instanceof Error&&error.message==='AUTH_UNAUTHORIZED'?'登入資料不正確，請重新輸入。':'未能驗證並讀取正式 Admin，請稍後再試。');
    }finally{setBusy(false);}
  };

  const continueLogin=async()=>{
    if(busy||!remembered)return;
    setBusy(true);setMessage('正在建立新的 24 小時登入…');
    try{
      const nextSession=await continueAdminBrowser(remembered);
      const active=await adminQueryClient.fetchQuery(adminCanonicalSessionQueryOptions());
      hydrateAdminFromCanonical(active);
      reconcileAdminSyncStatusFromCanonical(active);
      setRemembered(null);
      activate('SESSION',nextSession);
    }catch{
      setRemembered(null);
      setState('LOGIN');
      setMessage('未能繼續登入，請重新輸入登入編號及 PIN。');
    }finally{setBusy(false);}
  };

  const exit=async(forgetDevice:boolean)=>{
    if(busy)return;
    setBusy(true);
    try{
      await logoutAdminBrowser(forgetDevice);
      adminQueryClient.clear();
      setCanonicalMode(null);setSession(null);
      const nextRemembered=forgetDevice?null:await readRememberedAdminDevice();
      setRemembered(nextRemembered);
      setMessage(nextRemembered?'已登出。你可以按一下繼續登入。':'已安全登出。');
      setState(nextRemembered?'CONTINUE':'LOGIN');
    }catch{
      setCanonicalMode(null);setSession(null);setRemembered(null);
      setState('ERROR');setMessage('登入狀態未能確認；系統已停止顯示 Admin 內容，請重新整理後再試。');
    }finally{setBusy(false);}
  };

  if(state==='READY')return <>
    {canonicalMode==='SESSION'&&session?<aside className="admin-session-controls" aria-label="Admin 登入狀態">
      <span><b>{session.displayName}</b><small>登入至 {new Date(session.expiresAt).toLocaleString('zh-HK')}</small></span>
      <button type="button" disabled={busy} onClick={()=>void exit(false)}>登出</button>
      <button type="button" disabled={busy} onClick={()=>void exit(true)}>登出並忘記這部裝置</button>
    </aside>:null}
    {children}
  </>;

  return <main className="admin-canonical-gate">
    <form className="admin-canonical-card" onSubmit={event=>{event.preventDefault();void connect();}}>
      <small>CANONICAL ADMIN</small>
      <h1>{state==='CHECKING'?'正在檢查雲端設定':state==='CONTINUE'?'歡迎返嚟':state==='ERROR'?'未能確認登入狀態':'連接正式 Admin'}</h1>
      <p>{state==='CHECKING'?'正在確認呢個瀏覽器是否持有最新正式設定。':message}</p>
      {state==='LOGIN'?<>
        <label><span>登入編號</span><input autoComplete="username" value={loginId} onChange={event=>setLoginId(event.target.value.replace(/[^A-Za-z0-9._-]/g,'').slice(0,64))} placeholder="例如 1111"/></label>
        <label><span>PIN</span><input type="password" inputMode="numeric" autoComplete="current-password" value={pin} onChange={event=>setPin(event.target.value.replace(/\D/g,'').slice(0,8))} placeholder="4–8 位數字"/></label>
        <label className="admin-canonical-remember"><input type="checkbox" checked={rememberDevice} onChange={event=>setRememberDevice(event.target.checked)}/><span>記住這部裝置，24 小時後可按一下繼續登入</span></label>
        <button type="submit" disabled={busy||!loginId||pin.length<4}>{busy?'連接中…':'驗證並載入正式設定'}</button>
        <strong>唔會建立第二份 Admin 資料；驗證成功後只會以雲端最新 Canonical 發佈作本機編輯基礎。</strong>
      </>:state==='CONTINUE'&&remembered?<>
        <div className="admin-canonical-identity"><strong>{remembered.displayName}</strong><span>裝置：{remembered.deviceId}</span></div>
        <button type="button" disabled={busy} onClick={()=>void continueLogin()}>{busy?'確認中…':'繼續登入'}</button>
        <button type="button" className="secondary" disabled={busy} onClick={()=>{setRemembered(null);setState('LOGIN');setMessage('請輸入另一個 Admin 身份。');}}>使用其他帳戶</button>
      </>:state==='ERROR'?<button type="button" onClick={()=>window.location.reload()}>重新檢查</button>:null}
    </form>
  </main>;
}
