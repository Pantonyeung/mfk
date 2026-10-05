import {defineConfig} from '../../../../v3customer/node_modules/@playwright/test/index.mjs';
import {fileURLToPath} from 'node:url';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
export default defineConfig({
  testDir:'.',testMatch:['customer-integration-journey.spec.mjs','customer-integration-intake-regression.spec.ts'],timeout:60000,fullyParallel:false,workers:1,
  outputDir:join(tmpdir(),'mfp-customer-combined-qa-b4ae57a8'),
  use:{baseURL:'http://127.0.0.1:4194',channel:'chrome',trace:'retain-on-failure',screenshot:'only-on-failure'},
  webServer:{command:'npm run dev -- --port 4194 --strictPort',cwd:fileURLToPath(new URL('../../../../v3customer/',import.meta.url)),url:'http://127.0.0.1:4194',reuseExistingServer:false,timeout:60000},
});
