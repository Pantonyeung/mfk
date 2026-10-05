# MFP published catalog and combo integration — implementation handoff

Source: `57532e57997de6c3e00764b5a94fe98d7d6f8487` / [Draft PR667](https://github.com/Pantonyeung/mfk/pull/667). Dependent base: `b2b8be7c23998838f64bba221508cc79a71959d0`. Original main: `4ebc70dcc1f1bb74647440e5658d364611fe2c2e`. **Source/fixture evidence, not deployed.**

The reviewed adapter source `1d1fd2b2d6f789299cd096c799c5be89ef270026` contributes its three new files unchanged: admin-catalog-adapter.ts, admin-catalog-adapter.test.ts and catalog-read-binding.ts. Portable source patch SHA-256 was verified as eef72c2803fce8fe607e3cc837ad905392708e93bfcda3800ab69dba6f8c5ca3. PR664's source remains frozen.

## Result

- Ordering domain accepts truthful Admin published provenance alongside actual checkpoint provenance. It fabricates no checkpoint sequence, hash, applied time or HeadSeq.
- mfpOrderingSourceKey scopes family/store and actual published fingerprint or checkpoint hash. Workspace draft/held-draft reconciliation and cart comparison use this identity. Publication-wide material revision comparisons retain the approved conservative revalidation behavior; no semantic-comparison rewrite was made.
- V3SmtApp -> MfpApplicationRuntime -> MfpOrderingRuntime accepts optional catalogReadBinding and subscribeCatalogInvalidation props. useSyncExternalStore reads the binding's stable snapshot and supplies the validated catalog to the existing Pad/Mobile workspace. The actual checkpoint path remains when no binding is supplied.
- One reader handles admitted startup, network online, visible foreground and caller-injected invalidation. The binding retains single-flight and in-memory LKG. Offline/failure does not invent an empty menu. Retry makes one read; no fixed business polling or business write.
- UI freshness uses canonical publishedAt and actual reading/offline/error state. Refresh failure leaves LKG visible; initial failure offers the real error and retry. Current structure and stylesheet are retained.

## Composition boundary — still unbound by default

The caller supplies `<V3SmtApp catalogReadBinding={approvedBinding} subscribeCatalogInvalidation={approvedSubscription}/>`. It composes the existing binding/mapper with an approved store-specific reader and current admission context. Drop/recreate that binding when store/admission context changes; a previous store's LKG or pending read must not become another store's catalog.

Default main.tsx is unchanged and supplies no approved reader/admission. An unbound or failed source displays the actual unavailable/error state, without demo products. This closes the injectable configuration/UI composition slice, not deployed Admin -> MFP binding, a formal Web transaction host or complete no-APK operation.

Formal native quote, checkout, payment, order and history bindings remain unchanged. No new authentication/admission settings or transaction host are selected.

## Functional evidence

- Six focused files: 53 PASS, including 22 adapter and 7 new integration cases plus combo/domain/workspace/selector coverage.
- Real mapper -> existing domain/editor/runtime rendering: independent child defaults/options, explicit empty, ordinary options, quantity/service/edit preservation, conservative revalidation, provenance, both surfaces, admission-failure UI, LKG failure/offline behavior, lifecycle coalescing and cleanup.
- Focused existing cart/service/sequence cases: 10 PASS / 21 skipped.
- Final integration-file rerun: 7 PASS. Typecheck/build PASS; existing large-chunk warning remains.
- Integration does not change native production files. Existing native/Room results belong to PR664 and are not relabelled as fresh native execution here.

Domain/lifecycle and SSR tests do not certify a deployed mounted-browser path. LKG is memory-only; offline full reload recovery is not certified. Operational stock/capacity, admitted HTTP/doorbell reads, formal Web transactions, non-WALK_IN channels, device kill/reboot and physical printing remain unverified boundaries.

## Changed candidate files (12)

- [`.github/mfk-change-manifest.json`](https://github.com/Pantonyeung/mfk/blob/57532e57997de6c3e00764b5a94fe98d7d6f8487/.github/mfk-change-manifest.json)
- [`docs/handoff/MFP_COMBO_PUBLISHED_CATALOG_INTEGRATION_2026-10-05.md`](https://github.com/Pantonyeung/mfk/blob/57532e57997de6c3e00764b5a94fe98d7d6f8487/docs/handoff/MFP_COMBO_PUBLISHED_CATALOG_INTEGRATION_2026-10-05.md)
- [`v3smt/src/App.tsx`](https://github.com/Pantonyeung/mfk/blob/57532e57997de6c3e00764b5a94fe98d7d6f8487/v3smt/src/App.tsx)
- [`v3smt/src/admin-catalog-adapter.test.ts`](https://github.com/Pantonyeung/mfk/blob/57532e57997de6c3e00764b5a94fe98d7d6f8487/v3smt/src/admin-catalog-adapter.test.ts)
- [`v3smt/src/admin-catalog-adapter.ts`](https://github.com/Pantonyeung/mfk/blob/57532e57997de6c3e00764b5a94fe98d7d6f8487/v3smt/src/admin-catalog-adapter.ts)
- [`v3smt/src/catalog-read-binding.ts`](https://github.com/Pantonyeung/mfk/blob/57532e57997de6c3e00764b5a94fe98d7d6f8487/v3smt/src/catalog-read-binding.ts)
- [`v3smt/src/order-operations-runtime.tsx`](https://github.com/Pantonyeung/mfk/blob/57532e57997de6c3e00764b5a94fe98d7d6f8487/v3smt/src/order-operations-runtime.tsx)
- [`v3smt/src/ordering-domain.ts`](https://github.com/Pantonyeung/mfk/blob/57532e57997de6c3e00764b5a94fe98d7d6f8487/v3smt/src/ordering-domain.ts)
- [`v3smt/src/ordering-owner-closure.ts`](https://github.com/Pantonyeung/mfk/blob/57532e57997de6c3e00764b5a94fe98d7d6f8487/v3smt/src/ordering-owner-closure.ts)
- [`v3smt/src/ordering-runtime.tsx`](https://github.com/Pantonyeung/mfk/blob/57532e57997de6c3e00764b5a94fe98d7d6f8487/v3smt/src/ordering-runtime.tsx)
- [`v3smt/src/ordering-workspace.tsx`](https://github.com/Pantonyeung/mfk/blob/57532e57997de6c3e00764b5a94fe98d7d6f8487/v3smt/src/ordering-workspace.tsx)
- [`v3smt/src/published-catalog-ordering-integration.test.tsx`](https://github.com/Pantonyeung/mfk/blob/57532e57997de6c3e00764b5a94fe98d7d6f8487/v3smt/src/published-catalog-ordering-integration.test.tsx)
