> Sanitized historical review snapshot. Findings and identities apply to the timestamps and source SHAs below.
> GitHub publication status and integration cautions are recorded in the handoff README.

# Worker3 public HTTP and repository-config release inventory

Observed on 2026-10-05 around 16:48-16:54 UTC (2026-10-06 00:48-00:54 HKT). Repository scope: Pantonyeung/mfk only. Read-only public HTTP and repository configuration; no Cloudflare account API, live business action, authentication-metadata lookup or deployment.

**Finding: combo PR #664 is not currently reported by any of the checked public identities. The existing SMT domain and the current V3 POS acceptance host are different hosting paths.**

## Public identities actually read

| Surface | Exact public SHA | HTTP/client evidence |
|---|---|---|
| admin.morefunos.com | `f862f50699a462988ac79127275416145362266c` | GET /api/health and /release.json both 200 and agree. releaseId=v3admin-f862f50699a462988ac79127275416145362266c, configurationWritesEnabled=true, mode=ACCEPTANCE. Root links /assets/index-Wd1yJHiA.js; those actual client bytes contain the same SHA. |
| smt.morefunos.com | `c50c19aa88a9bdb3874c7513bb7f51493a9beb87` **wrapper SHA only** | GET /__mfk/build is public 200 JSON: surface=SMT, mode=WEB_ACCEPTANCE, buildId=mfp-v3-c50c19aa88a9-identity-acceptance, deployedAt=2026-10-05T00:15:40.304033Z. Root and /build-identity.json return the acceptance gate with HTTP 401. **Its client asset/source identity is not publicly verified.** |
| order.morefunos.com | `a8d8ab76896574dbf3f0ab09a15ec2c11154ff98` | GET /customer-build-identity.json is 200 JSON: surface=MFP_CUSTOMER_V3, sourceDirty=false, builtAt=2026-10-03T13:44:15.875Z. Root links /assets/index-CPYzB_X8.js; client bytes contain the same SHA. /release.json is 200 HTML SPA fallback, not a release identity. |
| mfk-mfp-v3-acceptance.yeungyi88.workers.dev | `1ac9a1841090e978c2e936e61dcccf02088e05d2` | This additional public host is explicitly declared by the repository's POS release target. Root is 200 MoreFun POS and links /assets/index-DcMRIg_H.js. GET /build-identity.json is 200 JSON, target=MFP_V3, buildId=mfp-v3-1ac9a1841090. Actual client bytes contain the same SHA. |

Fresh GitHub read confirms main=`4ebc70dcc1f1bb74647440e5658d364611fe2c2e`. PR #664 remains open/draft/unmerged with base=that main and head=`b2b8be7c23998838f64bba221508cc79a71959d0`.

These are observed public source/build identities, not an account-level inventory. No accepted-session read was attempted at gated SMT. No credential or gate bypass was sought.

## Exact source-declared hosting paths

1. **C50 SMT wrapper:** at `c50c19aa88a9bdb3874c7513bb7f51493a9beb87`, `v2local/wrangler.web-acceptance.jsonc` declares service `mfk-smt-web`, entry `v2local/web-acceptance-worker.ts`, ASSETS directory `v2local/dist` and worker-first routing. `v2local/package.json` builds that directory with Vite and declares deploy:web-acceptance using this config. The Worker serves /__mfk/build before the acceptance gate, matching the public response shape. **This does not establish which UI bytes were staged into the deployed dist.** In particular, a buildId with an mfp-v3 prefix does not prove the gated client is a V3 build. The C50 commit does not expose `v3smt/vite.config.ts` in GitHub (404).
2. **Main/PR #664 V3 POS target:** `.github/workflows/deploy-mfk-admin.yml` selects directory `v3smt` for target=pos and runs its build. `.github/scripts/v3-release-preflight.mjs` declares service `mfk-mfp-v3-acceptance`, host `mfk-mfp-v3-acceptance.yeungyi88.workers.dev` and identity `build-identity.json` (line 12). `makePosConfig` (line 175) generates an assets-only config pointing exactly to `v3smt/dist`; `loadConfig` uses that generated config, so a checked-in v3smt Wrangler file is not required. **This target does not point to smt.morefunos.com or mfk-smt-web.** `v3smt/vite.config.ts` emits the static identity and embeds the same object in the runtime bundle.
3. **Current Admin family:** the selected `f862...` family declares `v2admin/worker.ts` plus `../v3admin/dist` in `v2admin/wrangler.jsonc`. Its deploy workflow builds V3 assets with configuration writes enabled. This agrees with the current public Admin health/client release. Main's newer all/admin release path instead selects `v3admin/worker.ts` via `v3admin/wrangler.release.jsonc` and builds PRESERVATION with writes disabled. It is a different release family and must not be treated as the current C50/V3 Admin path.
4. **Customer:** main's V3 target declares `mfk-customer` / order.morefunos.com, `v3customer/dist` and worker.js in `v3customer/wrangler.release.jsonc`. The public Customer client is at the distinct SHA above. A combined all-target release would update this public UI too; the combo patch itself does not require that.

Binding declarations here are **SOURCE_DECLARED, NOT LIVE_VERIFIED**. C50 SMT declares ASSETS and ADMIN_API -> mfk-admin; main's legacy SMT config has ASSETS without that service declaration. Current selected Admin source declares its existing Admin/Keeta/Customer DOs and payment-evidence R2 binding; it does not declare PRODUCT_MEDIA. No account settings, real namespace IDs, bucket existence, active service bindings or access policy was inspected or inferred from these files.

## Combo reachability and accepted UI preservation

PR #664's candidate-owned manifest contains only the bounded native resolver/history, V3 ordering/history UI/domain, tests and handoff paths. It adds no Web host, route, deployment config or runtime/catalog adapter. Therefore:

- It is **not currently reachable as that exact candidate** on the observed domains or existing V3 acceptance host: all reported source SHAs differ from b2b8be7c23998838f64bba221508cc79a71959d0.
- Deploying the unchanged `v2local` build path will not include PR #664's `v3smt` changes. Repointing/staging assets into the old wrapper is a separate integration decision; no such automatic bridge is declared by the combo patch.
- An existing **POS-only** release path can target the separate V3 acceptance service and avoid replacing Admin or Customer assets. The checked-in workflow is pinned to `release/MFP-V3-ACCEPTANCE-2026-10-03`, while the combo PR is on `work/mfp-combo-child-options-worker1-20261005`; the release owner must assemble and pin its reviewed release candidate. The source does not declare a direct PR-branch deploy to the public SMT hostname.
- **Exact preservation of the currently served V3 acceptance UI is not established.** Its public manifest/client reports 1ac9a1841090e978c2e936e61dcccf02088e05d2, but GitHub in Pantonyeung/mfk returned 422 "No commit found" for that SHA, and source comparison returned 404. The release owner needs the matching local source/artifact before claiming an exact UI comparison against b2b8be7. No other repository was searched.
- Browser asset publication alone cannot apply the candidate's Android resolver/history changes or supply the missing Web formal host/catalog/transaction wiring previously audited. This inventory includes no live quote, checkout, payment, history or printing acceptance.

The smallest supported release conclusion is a coordinated, exact-source **POS-only** candidate on the existing V3 acceptance path, with the existing UI source recovered/compared first. No all-target release or public SMT cutover was performed or requested by this worker.

## Evidence artifacts

Selected public identity bodies and allowlisted HTTP headers are archived under `evidence/public/`; the complete capture hash inventory preserves provenance for omitted roots and client bundles. Unauthenticated public HTTP GETs supplied the recorded responses. No account-level settings were inspected.

Identity-body SHA-256:

- admin-release.json: 283ec227cf5e1c543bafa06477f71882ddc004120e21c963bb7baa57fad7e0b5
- admin-health.body: d03222b160f5767045b82323da204e76b145c86efae51ab3e7e1f2f1524aaee4
- smt-public-build.body: af6994f9c338378adcd7974e9b0e4c8335b02c98a87049dfc0d36fb24085aad2
- order-build-identity.body: d47c272070e85da88e1a690992cd553706c042321aaa2ed146759b7c27f2ac6b
- mfp-v3-acceptance-identity.body: a2a0fec67e70e636e68c3436fcb79c59604cba673081906d78b136731ccadfc0

No repository/product code edits, tests, infrastructure changes, push, merge, deployment or OTA occurred during this inventory. This thread's earlier adapter remains frozen.
