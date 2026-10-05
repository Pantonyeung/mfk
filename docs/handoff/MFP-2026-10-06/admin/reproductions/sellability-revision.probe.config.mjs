import {fileURLToPath} from 'node:url';

export default {
  root:fileURLToPath(new URL('../../../../../',import.meta.url)),
  resolve:{alias:{
    vitest:fileURLToPath(new URL('../../../../../v2local/node_modules/vitest/dist/index.js',import.meta.url)),
  }},
  test:{
    include:['docs/handoff/MFP-2026-10-06/admin/reproductions/sellability-revision.probe.test.ts'],
    environment:'node',
  },
};
