import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const dir=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');

test('Owner hosting uses a same-origin gateway to canonical authority without business authority',()=>{
  const config=fs.readFileSync(path.join(dir,'wrangler.jsonc'),'utf8');
  const worker=fs.readFileSync(path.join(dir,'worker.ts'),'utf8');
  assert.match(config,/"name": "mfk-owner"/);
  assert.match(config,/"pattern": "owner\.morefunos\.com"/);
  assert.match(config,/"custom_domain": true/);
  assert.match(config,/"not_found_handling": "single-page-application"/);
  assert.match(config,/"binding": "ADMIN_API"/);
  assert.match(config,/"service": "mfk-admin"/);
  assert.match(worker,/env\.ASSETS\.fetch/);
  assert.match(worker,/url\.pathname\.startsWith\('\/api\/owner\/'\)/);
  assert.match(worker,/env\.ADMIN_API\.fetch/);
  assert.match(worker,/service:'mfk-owner'/);
  for(const forbidden of[
    'D1Database',
    'DurableObject',
    'createFormalOrder',
    'PricingEngine',
    'PaymentEngine',
    'x-mfk-admin-publish-key',
  ])assert.equal(worker.includes(forbidden),false,forbidden);
});

test('Owner gateway forwards only the Owner API and preserves the host-only cookie response',async()=>{
  const runtime=(await import('../worker.ts?owner-read-only-gateway')).default;
  const calls=[];
  const env={
    ADMIN_API:{fetch:async request=>{
      calls.push(request);
      return new Response(JSON.stringify({role:'OWNER_READ_ONLY'}),{
        headers:{'content-type':'application/json','set-cookie':'__Host-mfk_session=opaque; Path=/; HttpOnly; Secure; SameSite=Lax'},
      });
    }},
    ASSETS:{fetch:async()=>new Response('asset')},
  };
  const response=await runtime.fetch(new Request('https://owner.morefunos.com/api/owner/auth/session?storeId=MF01',{
    headers:{cookie:'__Host-mfk_session=opaque'},
  }),env);
  assert.equal(calls.length,1);
  assert.equal(new URL(calls[0].url).pathname,'/api/owner/auth/session');
  assert.equal(calls[0].headers.get('origin'),'https://owner.morefunos.com');
  assert.equal(calls[0].headers.get('cookie'),'__Host-mfk_session=opaque');
  assert.match(String(response.headers.get('set-cookie')),/__Host-mfk_session=opaque/);
});
