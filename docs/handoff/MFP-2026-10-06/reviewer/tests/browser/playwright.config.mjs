import {root,sourcePath} from '../source-root.mjs';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
const {defineConfig}=await import(new URL('v3customer/node_modules/@playwright/test/index.mjs',root));
const port=process.env.MFP_REVIEW_PORT||'4325';
export default defineConfig({
 testDir:fileURLToPath(new URL('.',import.meta.url)),
 testMatch:['worker2-combined-journey.spec.mjs','worker2-main-single.spec.mjs'],
 timeout:60000,fullyParallel:false,workers:1,
 use:{baseURL:'http://127.0.0.1:'+port,channel:process.env.PLAYWRIGHT_CHANNEL||'chrome',trace:'retain-on-failure',screenshot:'only-on-failure'},
 outputDir:resolve(process.env.MFP_REVIEW_OUTPUT||'.reviewer-local-results','playwright'),
 webServer:{command:'npm run dev -- --port '+port+' --strictPort',cwd:resolve(sourcePath,'v3customer'),url:'http://127.0.0.1:'+port,reuseExistingServer:false,timeout:60000}
});
