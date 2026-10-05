# MFK Admin V3 + C50 security integration R1

Status: DEPLOYED / PUBLIC_IDENTITY_VERIFIED / PHYSICAL_NOT_VERIFIED

Verified implementation checkpoint: `808f1e564a55936b15c2a0e70e4b3f478a8a8451`

## Problem

Production source `c50c19aa88a9bdb3874c7513bb7f51493a9beb87` correctly delivered the accepted identity/session changes but the existing Admin deployment workflow built `v2admin`, so the public Admin returned to the old V2 interface. The complete V3 interface remains in donor `c77d7ef60964d1b5eb39ebd4bd855afd113f3382` on a separate lineage and still uses the legacy browser-readable session-token client.

## Bounded solution

- Keep `v2admin/worker.ts` as the only Admin backend; add only the cookie-session read bridge and release-manifest cache fence required by V3.
- Build the V3 browser assets and bind them to that same Worker/service.
- Replace the V3 legacy header-token client with the C50 24-hour HttpOnly cookie, remembered-device exchange, canonical session readback and logout behavior.
- Keep Admin canonical configuration, server Drafts and publication in the existing `AdminSyncStore`.
- Keep existing Cloudflare service name, custom domain, Durable Object identities, migrations, R2 and secrets.
- Keep the actual C50 Keeta and Customer runtime modules byte- and behavior-unchanged.
- Remove the donor's duplicate Worker, Wrangler configs, Keeta/Customer runtime copies, linked-test gateway and preview R2 Pages Functions. V3 is client assets only.
- Do not add a database. Existing `AdminSyncStore`, existing Durable Object identities and existing R2 bindings remain the only persistence used by this integration.

## Acceptance gates

1. No `sessionToken` or `x-mfk-admin-session` remains in the V3 browser client.
2. Login, remembered Continue, session readback, logout and forget-device are covered by focused tests.
3. Canonical, Draft, publish, versions and formal read requests use cookie credentials and bounded 401 session readback.
4. Category and Product formal pages remain connected to the existing server Draft provider.
5. V3 focused/full tests, V3 typecheck/build and complete V2 Admin test/build pass.
6. Deployment configuration retains the same Worker main, service name, bindings, migrations, R2, vars and required secrets; only the client asset directory changes.
7. Keeta and transaction/provider paths have zero candidate diff.
8. Exact source and client release identity are visible and stale assets fail closed.

## Verified evidence

- V3: 40 test files / 587 tests passed; TypeScript passed; production build passed.
- Existing Admin Worker: 46 test files / 354 tests passed; legacy compile-check passed.
- Wrangler dry-run read six V3 asset files and retained only the existing bindings: `ADMIN_SYNC`, `KEETA_RUNTIME`, `CUSTOMER_RUNTIME`, `CUSTOMER_PAYMENT_EVIDENCE`, `ASSETS` and existing Keeta vars.
- `v2admin/keeta-runtime.ts`, `v2admin/keeta-menu-projection.ts`, `v2admin/keeta-store-projection.ts` and `v2admin/customer-runtime.ts` have zero diff from C50.
- `v2admin/wrangler.jsonc` changes only the asset directory from `./dist` to `../v3admin/dist`; service name, Worker main, Durable Objects, migrations, R2, vars and secrets are unchanged.
- V3 accepts only the 24-hour HttpOnly cookie session and remembered-device flow. Browser-readable Admin session tokens are absent from production V3 client files.
- Login is blocked until the loaded client, fresh `/release.json` and Worker `sourceSha` agree. Menu/category/product/price presentation is blocked during canonical fetch and after a refetch failure; stale data is not rendered as usable data.
- Business data has no fixed polling. Release identity checks run once per minute; business data refreshes on mount, reconnect, focus, explicit refresh or existing invalidation seams.

## Remaining acceptance boundary

- Production source `f862f50699a462988ac79127275416145362266c` was deployed to the existing `mfk-admin` service on 2026-10-05 at Cloudflare deployment time `2026-10-05T01:45:37.539Z`.
- Cloudflare Version ID: `52d7fa7f-4e88-4880-a6b5-3169e2ed43fe` at 100% traffic. Previous deployment Version ID: `351cf28b-7c9c-4120-acba-747f137bc33e`.
- Public `https://admin.morefunos.com/api/health` returned exact `sourceSha=f862f50699a462988ac79127275416145362266c`.
- Public `/release.json` returned JSON release `v3admin-f862f50699a462988ac79127275416145362266c`, `configurationWritesEnabled=true`, `mode=ACCEPTANCE`, with `Cache-Control: no-store` and exact source header.
- Public Admin shell returned V3 asset `/assets/index-Wd1yJHiA.js`, exact source header and no-store cache policy; bundle contains the V3 and freshness-gate markers.
- Unauthenticated identity-session and canonical-active requests both returned `401` after deployment.
- The exact deployed source is remotely recoverable on `origin/work/MFP-ADMIN-V3-C50-INTEGRATION-2026-10-05`; no main merge was performed.
- No public Safari or physical-browser acceptance was performed because the Owner is away from the computer.
- Product image upload remains visibly unbound; this candidate deliberately adds no new R2 bucket or media API.
- Final merge and physical acceptance remain separate Owner decisions.

## Stop conditions

- Any second backend, database, config/session authority or Cloudflare namespace is required.
- Any Keeta runtime, token, OAuth, endpoint, payload, webhook or provider mutation changes.
- Any Customer, MFP transaction, Order, Pricing, Payment, Fulfillment, Print, Builder or OTA change.
- Any production deployment without a new exact-SHA Owner `PROMOTE`.
