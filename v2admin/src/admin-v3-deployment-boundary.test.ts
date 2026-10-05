import {existsSync,readFileSync} from 'node:fs';
import {describe,expect,it} from 'vitest';

const read=(path:string)=>readFileSync(new URL(path,import.meta.url),'utf8');
const json=(path:string)=>JSON.parse(read(path));

describe('Admin V3 single-runtime deployment boundary',()=>{
  it('serves the V3 client from the existing mfk-admin Worker and existing bindings',()=>{
    const config=json('../wrangler.jsonc');
    expect(config.name).toBe('mfk-admin');
    expect(config.main).toBe('./worker.ts');
    expect(config.assets).toMatchObject({directory:'../v3admin/dist',binding:'ASSETS',not_found_handling:'single-page-application'});
    expect(config.durable_objects.bindings.map((row:{name:string})=>row.name)).toEqual(['ADMIN_SYNC','KEETA_RUNTIME','CUSTOMER_RUNTIME']);
    expect(config.r2_buckets).toEqual([{binding:'CUSTOMER_PAYMENT_EVIDENCE',bucket_name:'mfk-customer-payment-evidence'}]);
  });

  it('does not leave a second V3 Worker, Wrangler config, provider runtime, or Pages Function',()=>{
    for(const path of [
      '../../v3admin/worker.ts',
      '../../v3admin/wrangler.jsonc',
      '../../v3admin/wrangler.release.jsonc',
      '../../v3admin/wrangler.linked-test.jsonc',
      '../../v3admin/customer-runtime.ts',
      '../../v3admin/keeta-runtime.ts',
      '../../v3admin/keeta-menu-projection.ts',
      '../../v3admin/keeta-store-projection.ts',
      '../../v3admin/linked-test-worker.ts',
      '../../v3admin/functions/api/preview-health.js',
      '../../v3admin/functions/api/product-media.js',
      '../../v3admin/functions/media/products.js',
    ])expect(existsSync(new URL(path,import.meta.url))).toBe(false);
  });

  it('tests and builds V3 but deploys only through the existing V2 Worker config',()=>{
    const workflow=read('../../.github/workflows/deploy-mfk-admin.yml');
    expect(workflow).toContain("working-directory: v3admin");
    expect(workflow).toContain('VITE_MFK_V3_CONFIG_WRITES_ENABLED:');
    expect(workflow).toContain('MFK_V3ADMIN_RELEASE_ID:');
    expect(workflow).toContain('npm run typecheck');
    expect(workflow).toContain('npx --yes wrangler@latest deploy --dry-run');
    expect(workflow).not.toContain('wrangler.release.jsonc');
    expect(workflow).not.toContain('wrangler.linked-test.jsonc');
  });
});
