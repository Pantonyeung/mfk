// Build refresh: Admin-shared dining labels + hardened source lanes.
interface Env{
  ASSETS:{fetch(request:Request):Promise<Response>};
  ADMIN_API:{fetch(request:Request):Promise<Response>};
  WEB_ACCEPTANCE_TOKEN:string;
  MFK_SOURCE_SHA:string;
  MFK_BUILD_ID:string;
  MFK_VERSION:{id:string;timestamp:string};
}

const COOKIE='mfk_smt_web_acceptance';
const SESSION_COOKIE='mfk_smt_web_acceptance_session';
const MAX_AGE=72*60*60;
const MFP_SESSION_COOKIE='__Host-mfk_session';
const MFP_REMEMBER_COOKIE='__Host-mfk_remember';

function cookieValue(request:Request,name:string){
  const raw=request.headers.get('cookie')||'';
  for(const part of raw.split(';')){
    const [key,...rest]=part.trim().split('=');
    if(key===name)return decodeURIComponent(rest.join('='));
  }
  return '';
}

async function sessionProof(token:string){
  const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode('MFK-SMT-WEB-ACCEPTANCE:'+token)));
  return [...bytes].map(value=>value.toString(16).padStart(2,'0')).join('');
}

async function authorized(request:Request,env:Env){
  const token=String(env.WEB_ACCEPTANCE_TOKEN||'');
  if(!token)return false;
  const legacy=cookieValue(request,COOKIE);
  if(legacy===token)return true;
  const proof=cookieValue(request,SESSION_COOKIE);
  return Boolean(proof)&&proof===await sessionProof(token);
}

function gateResponse(){
  return new Response(
    '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>SMT Web Acceptance</title><body style="font-family:system-ui;padding:32px"><h1>SMT Web 驗收模式</h1><p>需要使用臨時驗收連結先可以進入。</p></body>',
    {status:401,headers:{'content-type':'text/html; charset=utf-8','cache-control':'no-store'}},
  );
}

function json(value:unknown,status=200){
  return new Response(JSON.stringify(value),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store'}});
}

function fnv1a(value:string){
  let hash=0x811c9dc5;
  for(let index=0;index<value.length;index++){
    hash^=value.charCodeAt(index);
    hash=Math.imul(hash,0x01000193)>>>0;
  }
  return hash.toString(16).padStart(8,'0');
}

function redactPublicMfpConfig(input:unknown){
  if(!input||typeof input!=='object'||Array.isArray(input))throw new Error('PUBLIC_MFP_CONFIG_INVALID');
  const row=input as Record<string,unknown>;
  if(!row.snapshot||typeof row.snapshot!=='object'||Array.isArray(row.snapshot))throw new Error('PUBLIC_MFP_CONFIG_INVALID');
  const {staffAuth:_staffAuth,...snapshot}=row.snapshot as Record<string,unknown>;
  if(!snapshot.catalog)throw new Error('PUBLIC_MFP_CONFIG_CATALOG_REQUIRED');
  const base={
    schema:row.schema,
    storeId:row.storeId,
    revision:row.revision,
    publishedAt:row.publishedAt,
    adminFingerprint:row.adminFingerprint,
    snapshot,
  };
  return Object.freeze({...base,fingerprint:'fnv1a32:'+fnv1a(JSON.stringify(base))});
}

function mfpIdentityCookieHeader(request:Request){
  const pairs=[MFP_SESSION_COOKIE,MFP_REMEMBER_COOKIE]
    .map(name=>[name,cookieValue(request,name)] as const)
    .filter(([,value])=>Boolean(value))
    .map(([name,value])=>name+'='+encodeURIComponent(value));
  return pairs.join('; ');
}

function mfpMutationAllowed(request:Request,url:URL){
  const origin=String(request.headers.get('origin')||'');
  const site=String(request.headers.get('sec-fetch-site')||'');
  return origin===url.origin&&(!site||site==='same-origin')&&request.headers.get('x-mfk-csrf')==='MFK_IDENTITY_V1';
}

function mfpCanonicalHeaders(request:Request,url:URL,includeJson=false){
  const headers=new Headers({accept:'application/json',origin:url.origin,'sec-fetch-site':'same-origin'});
  const cookie=mfpIdentityCookieHeader(request);
  if(cookie)headers.set('cookie',cookie);
  if(request.headers.get('x-mfk-csrf')==='MFK_IDENTITY_V1')headers.set('x-mfk-csrf','MFK_IDENTITY_V1');
  if(includeJson)headers.set('content-type','application/json');
  return headers;
}

async function proxyMfpIdentity(request:Request,url:URL,env:Env){
  const suffix=url.pathname.slice('/__mfk/mfp-auth'.length)||'/';
  const read=suffix==='/auth/session'||suffix==='/auth/remembered-device';
  const allowed=
    request.method==='GET'&&read||
    request.method==='POST'&&['/auth/challenge','/auth/verify','/auth/session','/auth/remembered-device'].includes(suffix)||
    request.method==='DELETE'&&suffix==='/auth/remembered-device';
  if(!allowed)return json({code:'MFP_IDENTITY_ROUTE_BLOCKED'},403);
  if(request.method!=='GET'&&!mfpMutationAllowed(request,url))return json({code:'AUTH_FORBIDDEN'},403);
  const target=new URL('https://admin.morefunos.com/api/identity/mfp'+suffix);
  target.searchParams.set('storeId','MF01');
  let body:BodyInit|undefined;
  if(request.method!=='GET'){
    const source=await request.text();
    if(source.length>16_384)return json({code:'AUTH_INPUT_TOO_LARGE'},413);
    body=source;
  }
  const response=await env.ADMIN_API.fetch(new Request(target.toString(),{
    method:request.method,
    headers:mfpCanonicalHeaders(request,url,request.method!=='GET'),
    body,
    redirect:'manual',
  }));
  const headers=new Headers(response.headers);
  headers.set('cache-control','no-store');
  headers.set('content-type','application/json; charset=utf-8');
  return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
}

async function proxyMfpFormalCommand(request:Request,url:URL,env:Env){
  if(request.method!=='POST')return json({code:'MFP_FORMAL_COMMAND_METHOD_NOT_ALLOWED'},405);
  if(!mfpMutationAllowed(request,url))return json({code:'AUTH_FORBIDDEN'},403);
  const target='https://admin.morefunos.com/api/identity/mfp/authorize-command?storeId=MF01';
  const authority=await env.ADMIN_API.fetch(new Request(target,{
    method:'POST',headers:mfpCanonicalHeaders(request,url,true),body:'{}',redirect:'manual',
  }));
  if(!authority.ok){
    const body=await authority.json().catch(()=>({code:'MFP_SESSION_UNKNOWN'}));
    return json(body,authority.status);
  }
  // Formal off-LAN routing must terminate in the existing Store Kernel. No such
  // binding exists yet, so a valid staff Session still fails closed here.
  return json({code:'REMOTE_OFF_LAN_COMMAND_PATH_NOT_IMPLEMENTED'},501);
}

async function smmAcceptanceProbe(env:Env){
  try{
    const target='https://smm.morefunos.com/api/smm/acceptance/smt/pending?storeId=MF01';
    const response=await fetch(target,{method:'GET',headers:{accept:'application/json','x-mfk-web-acceptance':String(env.WEB_ACCEPTANCE_TOKEN||'')}});
    const body=await response.json().catch(()=>({})) as Record<string,unknown>;
    const orders=Array.isArray(body.orders)?body.orders:[];
    return Object.freeze({ok:response.ok,status:response.status,pendingCount:orders.length,pendingSubmissionIds:orders.slice(0,10).map(raw=>String((raw as any)?.request?.submissionId||'')).filter(Boolean)});
  }catch{return Object.freeze({ok:false,status:0,pendingCount:0,pendingSubmissionIds:[] as string[]});}
}

async function smmAcceptanceHealth(env:Env){
  try{
    const target='https://smm.morefunos.com/api/smm/acceptance/smt/pending?storeId=MF01';
    const response=await fetch(target,{
      method:'GET',
      headers:{
        accept:'application/json',
        'x-mfk-web-acceptance':String(env.WEB_ACCEPTANCE_TOKEN||''),
      },
    });
    return Object.freeze({ok:response.ok,status:response.status});
  }catch{
    return Object.freeze({ok:false,status:0});
  }
}

async function proxySmmAcceptance(request:Request,url:URL,env:Env){
  const suffix=url.pathname.slice('/__mfk/smm-acceptance'.length)||'/';
  const allowed=
    request.method==='GET'&&suffix==='/pending'||
    request.method==='POST'&&(suffix==='/ack'||suffix==='/projection');
  if(!allowed)return new Response(JSON.stringify({code:'WEB_ACCEPTANCE_SMM_PROXY_BLOCKED'}),{
    status:403,
    headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store'},
  });

  const targetPath=suffix==='/pending'
    ?'/api/smm/acceptance/smt/pending'
    :suffix==='/projection'
      ?'/api/smm/acceptance/smt/projection'
      :'/api/smm/acceptance/smt/ack';
  const target=new URL('https://smm.morefunos.com'+targetPath);
  target.searchParams.set('storeId','MF01');

  const headers=new Headers();
  headers.set('accept','application/json');
  headers.set('x-mfk-web-acceptance',String(env.WEB_ACCEPTANCE_TOKEN||''));
  if(request.method==='POST')headers.set('content-type','application/json');

  const response=await fetch(target.toString(),{
    method:request.method,
    headers,
    body:request.method==='POST'?await request.text():undefined,
  });
  const outHeaders=new Headers(response.headers);
  outHeaders.set('cache-control','no-store');
  outHeaders.set('content-type','application/json; charset=utf-8');
  return new Response(response.body,{status:response.status,statusText:response.statusText,headers:outHeaders});
}

async function proxySmmFulfillment(request:Request,url:URL,env:Env){
  const suffix=url.pathname.slice('/__mfk/smm-fulfillment'.length)||'/';
  const allowed=request.method==='GET'&&suffix==='/pending'||request.method==='POST'&&suffix==='/ack';
  if(!allowed)return new Response(JSON.stringify({code:'WEB_ACCEPTANCE_SMM_FULFILLMENT_PROXY_BLOCKED'}),{status:403,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store'}});
  const targetPath=suffix==='/pending'?'/api/smm/acceptance/smt/fulfillment/pending':'/api/smm/acceptance/smt/fulfillment/ack';
  const target=new URL('https://smm.morefunos.com'+targetPath);target.searchParams.set('storeId','MF01');
  const headers=new Headers({accept:'application/json','x-mfk-web-acceptance':String(env.WEB_ACCEPTANCE_TOKEN||'')});
  if(request.method==='POST')headers.set('content-type','application/json');
  const response=await fetch(target.toString(),{method:request.method,headers,body:request.method==='POST'?await request.text():undefined});
  const outHeaders=new Headers(response.headers);outHeaders.set('cache-control','no-store');outHeaders.set('content-type','application/json; charset=utf-8');
  return new Response(response.body,{status:response.status,statusText:response.statusText,headers:outHeaders});
}

async function proxyAdmin(request:Request,url:URL){
  const suffix=url.pathname.slice('/__mfk/admin'.length)||'/';
  const allowed=
    request.method==='GET'&&(suffix==='/api/admin-sync/active'||suffix==='/api/admin-sync/events')||
    request.method==='POST'&&(suffix==='/api/admin-sync/ack'||suffix==='/api/admin-sync/dining-occupancy');

  if(!allowed)return new Response(JSON.stringify({code:'WEB_ACCEPTANCE_PROXY_BLOCKED'}),{
    status:403,
    headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store'},
  });

  if(request.method==='POST'&&suffix==='/api/admin-sync/ack'){
    return new Response(JSON.stringify({
      state:'WEB_ACCEPTANCE_ACK_SKIPPED',
      detail:'Temporary public SMT is not registered as a production device.',
    }),{
      status:200,
      headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store'},
    });
  }

  const target=new URL('https://admin.morefunos.com'+suffix);
  target.search=url.search;

  const headers=new Headers(request.headers);
  headers.delete('cookie');
  headers.delete('host');
  headers.set('origin','https://appassets.androidplatform.net');
  headers.set('x-mfk-web-acceptance','1');

  const upstream=new Request(target.toString(),{
    method:request.method,
    headers,
    body:request.method==='GET'||request.method==='HEAD'?undefined:request.body,
    redirect:'manual',
  });
  const response=await fetch(upstream);
  if(suffix==='/api/admin-sync/active'&&response.ok){
    try{
      const projected=redactPublicMfpConfig(await response.json());
      const headers=new Headers(response.headers);
      headers.set('content-type','application/json; charset=utf-8');
      headers.set('cache-control','no-store');
      headers.set('x-mfk-config-projection','PUBLIC_MFP_REDACTED');
      return new Response(JSON.stringify(projected),{status:response.status,statusText:response.statusText,headers});
    }catch{return json({code:'PUBLIC_MFP_CONFIG_REDACTION_FAILED'},502);}
  }
  return response;
}

export default{
  async fetch(request:Request,env:Env){
    const url=new URL(request.url);
    const supplied=url.searchParams.get('access')||'';
    const expected=String(env.WEB_ACCEPTANCE_TOKEN||'');

    if(url.pathname==='/__mfk/build'&&request.method==='GET'){
      return new Response(JSON.stringify({
        product:'MFK',
        surface:'SMT',
        mode:'WEB_ACCEPTANCE',
        sourceSha:String(env.MFK_SOURCE_SHA||'UNKNOWN'),
        buildId:String(env.MFK_BUILD_ID||env.MFK_VERSION?.id||'UNKNOWN'),
        deployedAt:String(env.MFK_VERSION?.timestamp||'UNKNOWN'),
      }),{headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store'}});
    }

    if(expected&&supplied===expected){
      const proof=await sessionProof(expected);
      url.searchParams.delete('access');
      const location=url.pathname+(url.search?url.search:'')+(url.hash?url.hash:'');
      return new Response(null,{
        status:302,
        headers:{
          location:location||'/',
          'set-cookie':SESSION_COOKIE+'='+encodeURIComponent(proof)+'; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age='+MAX_AGE,
          'cache-control':'no-store',
        },
      });
    }

    if(!await authorized(request,env))return gateResponse();

    if(url.pathname==='/__mfk/health'){
      const smmAcceptance=await smmAcceptanceHealth(env);
      return new Response(JSON.stringify({
        ok:true,
        mode:'WEB_ACCEPTANCE_ONLY',
        productionConsumers:false,
        physicalPrint:false,
        cashDrawer:false,
        smmAcceptance,
        expiresInHours:72,
      }),{
        headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store'},
      });
    }

    if(url.pathname==='/__mfk/smm-acceptance/diagnostics'){
      const probe=await smmAcceptanceProbe(env);
      return new Response(JSON.stringify({ok:probe.ok,mode:'WEB_ACCEPTANCE_ONLY',...probe}),{headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store'}});
    }

    if(url.pathname.startsWith('/__mfk/mfp-auth/')){
      return proxyMfpIdentity(request,url,env);
    }

    if(url.pathname==='/__mfk/mfp-command'){
      return proxyMfpFormalCommand(request,url,env);
    }

    if(url.pathname.startsWith('/__mfk/smm-fulfillment/')){
      return proxySmmFulfillment(request,url,env);
    }

    if(url.pathname.startsWith('/__mfk/smm-acceptance/')){
      return proxySmmAcceptance(request,url,env);
    }

    if(url.pathname.startsWith('/__mfk/admin/')){
      return proxyAdmin(request,url);
    }

    const response=await env.ASSETS.fetch(request);
    const headers=new Headers(response.headers);
    headers.set('cache-control',url.pathname.startsWith('/assets/')?'public, max-age=300':'no-store');
    headers.set('x-mfk-smt-mode','WEB_ACCEPTANCE_ONLY');
    return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
  },
};
