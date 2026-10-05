# MFK Admin V3 + C50 security integration R1

Status: PREPARE / SOURCE ONLY

## Problem

Production source `c50c19aa88a9bdb3874c7513bb7f51493a9beb87` correctly delivered the accepted identity/session changes but the existing Admin deployment workflow built `v2admin`, so the public Admin returned to the old V2 interface. The complete V3 interface remains in donor `c77d7ef60964d1b5eb39ebd4bd855afd113f3382` on a separate lineage and still uses the legacy browser-readable session-token client.

## Bounded solution

- Keep `v2admin/worker.ts` from C50 as the only Admin backend.
- Build the V3 browser assets and bind them to that same Worker/service.
- Replace the V3 legacy header-token client with the C50 24-hour HttpOnly cookie, remembered-device exchange, canonical session readback and logout behavior.
- Keep Admin canonical configuration, server Drafts and publication in the existing `AdminSyncStore`.
- Keep existing Cloudflare service name, custom domain, Durable Object identities, migrations, R2 and secrets.
- Keep Keeta byte- and behavior-unchanged.
- Retain the V3 donor's pure POS tender, print-template and isolated linked-test contracts required by the imported UI; they add no runtime authority or persistence.

## Acceptance gates

1. No `sessionToken` or `x-mfk-admin-session` remains in the V3 browser client.
2. Login, remembered Continue, session readback, logout and forget-device are covered by focused tests.
3. Canonical, Draft, publish, versions and formal read requests use cookie credentials and bounded 401 session readback.
4. Category and Product formal pages remain connected to the existing server Draft provider.
5. V3 focused/full tests, V3 typecheck/build and complete V2 Admin test/build pass.
6. Deployment configuration retains the same Worker main, service name, bindings, migrations, R2, vars and required secrets; only the client asset directory changes.
7. Keeta and transaction/provider paths have zero candidate diff.
8. Exact source and client release identity are visible and stale assets fail closed.

## Stop conditions

- Any second backend, database, config/session authority or Cloudflare namespace is required.
- Any Keeta runtime, token, OAuth, endpoint, payload, webhook or provider mutation changes.
- Any Customer, MFP transaction, Order, Pricing, Payment, Fulfillment, Print, Builder or OTA change.
- Any production deployment without a new exact-SHA Owner `PROMOTE`.
