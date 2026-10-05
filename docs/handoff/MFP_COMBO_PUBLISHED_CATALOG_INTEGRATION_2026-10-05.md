# MFP published catalog and combo integration candidate

Integration base: `b2b8be7c23998838f64bba221508cc79a71959d0` (reviewed Combo Child Options, frozen PR #664). Original main: `4ebc70dcc1f1bb74647440e5658d364611fe2c2e`. Branch: `work/mfp-combo-catalog-integration-worker1-20261005`. Final SHA is recorded in the Draft PR and parent return.

Parent explicitly accepted Worker 2's independent combo and adapter review and authorized this bounded integration. The reviewed three-file adapter from `1d1fd2b2d6f789299cd096c799c5be89ef270026` is incorporated without edits. Its portable patch SHA256 was verified as `eef72c2803fce8fe607e3cc837ad905392708e93bfcda3800ab69dba6f8c5ca3`. PR #664's branch remains at its frozen SHA.

## Result

- The domain accepts either actual checkpoint provenance or actual published Admin provenance. No sequence/hash/time is fabricated to impersonate a checkpoint. Existing child selection and pricing logic is retained.
- `mfpOrderingSourceKey()` scopes source family/store/fingerprint or real checkpoint hash. Current workspace draft/held-draft reconciliation and cart comparison use it. Global publication revisions retain the explicitly approved conservative revalidation behavior; no semantic comparator or new business behavior is introduced.
- `V3SmtApp` -> `MfpApplicationRuntime` -> `MfpOrderingRuntime` accepts an injected `MfpCatalogReadBinding` and optional invalidation subscription. The runtime subscribes to its stable snapshot and supplies the validated catalog directly to the current Pad/Mobile workspace. With no injected binding, the current real checkpoint path remains unchanged.
- The runtime owns event composition over that one reader: admitted startup, network online, visible foreground and caller-injected invalidation. Single-flight/LKG remain in the reviewed binding. Offline status does not invent an empty menu, and retry makes one read. No fixed polling or business write.
- Published catalog status uses the canonical publish time and actual read/offline/error state. Initial errors display the binding's real unavailable/error code with retry; failed refresh keeps LKG visible. Existing Pad/Mobile structure and stylesheet are retained.

## Injection boundary

The composition point is `<V3SmtApp catalogReadBinding={approvedBinding} subscribeCatalogInvalidation={approvedSubscription}/>` (or the same optional props on the application/ordering runtime). A caller can compose the reviewed factories with its approved store-specific published reader. This candidate does not select credentials, headers, a deployed route or admission settings.

The default `main.tsx` supplies no approved published-read caller and is intentionally unchanged. It still renders the current unavailable/checkpoint path when no real source exists. A supplied binding whose admission/read fails renders the actual failure and does not substitute demo products. Parent's read-admission owner must provide the approved caller before claiming deployed Admin -> MFP data wiring. The caller must change/drop its binding when store/admission context changes; the mapper and binding remain store-scoped.

No formal Web transaction host is selected here. Native quote/checkout/order/payment/history bindings are unchanged. This closes the injectable configuration/UI composition slice, not the no-APK host decision or a full operating Web POS.

## Functional evidence

Combined command:

`npm test -- src/published-catalog-ordering-integration.test.tsx src/admin-catalog-adapter.test.ts src/combo-child-options.test.tsx src/ordering-domain.test.ts src/ordering-workspace.test.tsx src/ordering-selector.test.ts`

Result: 6 files, 53 tests pass. Includes 7 new integration cases and all 22 reviewed adapter cases. The integration cases exercise real published mapper -> existing ordering domain/child editor/runtime rendering; independent main/addon child options/defaults, explicit empty, ordinary options, quantity/service/edit preservation, conservative revalidation, cart provenance, both surfaces, actual admission-failure UI, LKG failure/offline UI, and lifecycle coalescing/cleanup.

Focused existing cart command:

`npm test -- src/ordering-owner-closure.test.ts -t 'ORIGINAL|SORT|COMBINE|notes|service modes|service-mode|sequence preview|cartLineId'`

Result: 10 pass, 21 skipped. Only relevant cart/service/sequence functional cases selected; no security-only suite invoked.

Final new integration file rerun: 7 pass. `npm run typecheck` passes; `npm run build` passes. Vite retains its existing large-chunk warning. No Android/native production file changed in this integration; accepted native/Room evidence remains attached to the frozen combo candidate rather than being relabelled as new execution.

Initial red: the SSR test expected lowercase datetime while React emits dateTime; Node's absent onLine value also exposed an unknown-network display issue, which was corrected. A later typecheck caught incomplete new test-port fixtures; those fixtures now implement the required sync/quote signatures and final checks pass.

## Limits and review return

Tests include domain/lifecycle behavior and SSR of the current runtime/workspace, not a deployed or mounted-browser acceptance claim. Published LKG is memory-only; offline page reload recovery is not certified. Operational stock/capacity, actual admitted HTTP/doorbell read, formal Web transactions, non-WALK_IN channels, APK kill/reboot and physical printing remain external acceptance work. No new auth/admission/host, second authority/database, settings change, merge, deployment or OTA performed. Worker 2 must recheck the exact integrated SHA before parent release coordination.
