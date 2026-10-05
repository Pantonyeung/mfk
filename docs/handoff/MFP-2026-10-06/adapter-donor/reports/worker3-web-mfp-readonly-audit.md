> Sanitized historical review snapshot. Findings and identities apply to the timestamps and source SHAs below.
> GitHub publication status and integration cautions are recorded in the handoff README.

# Worker3: Web MFP formal operating path — read-only source audit

Initial read-only audit: 2026-10-05. Repository: Pantonyeung/mfk.
BASE = HEAD = 4ebc70dcc1f1bb74647440e5658d364611fe2c2e.
Commit: Merge pull request #663 from Pantonyeung/work/MFK-S4-FRONTLINE-OPERATIONS-R1.
At the initial audit snapshot: no product tracked-file changes; clean working tree.
The authorized implementation and completed offline verification are recorded below. No live order/payment, credential change, merge, deployment or OTA was performed.

## Admission evidence

The supplied Owner handoff was read in full and locally verified before source work.
Fresh GitHub repository metadata, main clone, #660 body and all 54 comments were read. Latest relevant #660 comment 5997722459 pins the same baseline and authorizes combo-child options work. Web product decision: 5997543694; later correction: 5997707652.
Read root AGENTS.md, COMMANDER_CURRENT.md, HANDOFF_CURRENT.md, docs/control/MFK_CHANGE_CONTROL.md and docs/plan/MFP_V3_POS_SOURCE_BINDINGS_AND_OTA_ROADMAP_2026-10-03.md. No nested AGENTS.md or .agents skills exist in the tracked clone.
GOVERNANCE_DRIFT: Commander/Handoff still describe a pre-merge WIP and V2-reference-only posture. Latest supplied Owner handoff and #660 explicitly supersede those historical restrictions. No controlling docs were edited and no historical security gates were added to this task.

## Exact first missing adapter

The first break is Admin published configuration → current MFP ordering catalog.

v3smt/src/main.tsx starts the sync coordinator. v3smt/src/sync-binding.ts:11-20 implements every data read/ACK as MFP_SYNC_BINDING_UNAVAILABLE and its doorbell is a no-op; line 40 installs that transport.
v3smt/src/ordering-runtime.tsx:23 reads only mfpSyncProjectionStore.readActive() and sends it to selectMfpOrderingCatalog.
v3smt/src/ordering-selector.ts:143 expects CATEGORY, PRODUCT, OPTION_SET, COMBO_POOL and COMBO entities, including integer published money facts, defaults and per-product links.
The actual Admin publisher retains a snapshot envelope with catalog/optionCenter/productMedia/posTenders, rather than that checkpoint/delta projection. Repository search found MFK_SYNC_HEAD_V1, MFK_SYNC_CHECKPOINT_V1 and MFK_PORT_CHANGE_V1 production definitions only in the V3 browser sync port, not a server/native producer. Therefore implementing fetch alone cannot satisfy the current catalog contract. The source does not show an actual Admin-envelope→MFP catalog/active-projection adapter.

Existing actual Admin path:
v3admin/src/formal-draft.tsx:145 POST /api/admin-browser/draft/publish → v3admin/worker.ts:1204 creates the canonical Admin envelope → line 1212 persists it to the existing AdminSyncStore active key → /admin-browser/active at line 1753 returns published browser readback → v3admin/src/canonical.ts:23 reads it.
This is existing configuration capability, not proof of deployed endpoint acceptance, and not an MFP reader binding.

Do not invent HeadSeq from Admin revision. MfpOrderingProjectionIdentity (ordering-domain.ts:1-12) presently requires appliedSeq/projectionHash/appliedAt and the real source carries publishedAt/sourceRevision/sourceFingerprint. A minimal adapter needs truthful source provenance, not a synthetic checkpoint producer.

## Remaining operating chain

| Stage | Existing capability | Missing Web wiring / limits |
|---|---|---|
| Catalog | Published Admin snapshot; V2 catalog/options/combo mapping; V3 current ordering UI/selector | Unbound sync transport and missing envelope→UI catalog mapping |
| Formal quote | FormalQuoteRoomProducer:62; resolves fresh ADMIN_ACTIVE_CONFIGURATION and POS_TENDER_POLICY, using FormalQuoteSelectionResolver, creates FORMAL_QUOTE and normalized selections | checkout-runtime.ts:11 always uses createMfpFormalCheckoutNativeAuthority; formal-business-native-transport.ts:195 rejects public Web before transport |
| Commit + payment | FormalBusinessCommandBridgeController:69 installs CHECKOUT_PAYMENT_CONFIRM; FormalCheckoutPaymentConfirmHandler:220 assembles one coordinator request; FormalCheckoutCommitFactory:67-76 writes display sequence + ORDER + PAYMENT plus receipt/outbox atomically | security-runtime.ts:9-10 installs only native command transport; formal-business-native-transport.ts:58 rejects public writes. Do not create a separate Web order then a separate Web payment |
| Tender | FormalCheckoutRoomTenderProducer uses existing published tender policy; cash=CASH_COUNTED, electronic=STAFF_CONFIRMED | Browser tender array is populated only by native quote response. Provider-verified payment is not claimed |
| Canonical history | FormalCanonicalOrderReadProducer:143 reads canonical ORDER; :171 lists same ORDER table. Frozen items, options, combo selections, amounts, tender audit and identity come from persisted JSON, not the latest menu | order-operations-runtime.tsx:44-62 binds native list/detail. formal-business-native-transport.ts:117 rejects public reads. readOperations and splitCheckout remain unavailable even on native |
| Uncertain submission | store-kernel-port.ts:195,219,225 performs canonical readback before resubmission of an existing outbox command; same submission/idempotency preserved | No browser HTTP transport to this receipt API |
| Restart recovery | Room persistence; bounded Dexie command outbox | checkout-domain.ts:249 keeps stable identity in a session closure. No startup pending-outbox enumeration or UI reattachment was found; reopening checkout makes a new identity. Existing memory-based tests do not prove browser reload recovery |
| Printing | Optional native print gateway | Must remain a separate capability; missing print carrier must not block quote/checkout/history |

Combo-child rejection exists at FormalQuoteSelectionResolver.java:194. This is Worker1's assigned gap, not another reason to rebuild quote or change their files.

## Reuse candidates and exclusions

1. v2local/src/runtime/admin-config-projection.ts:113 projectSyncedOrderingCatalog and its combo/pool functions show the real snapshot field mapping: optionCenter.sets/productLinks/defaultOptionIds, media, catalog and combo bands. Reuse mapping semantics only. Its moneyMinor at line 99 uses Number/Math.round, and runtimeSellable at line 107 reads V2 localStorage with an available fallback; neither is authoritative V3 pricing/availability.
2. v3admin/src/canonical.ts and contracts/admin-browser-active-readback-v1.ts supply the existing published read DTO. Parent's simple-login/Admin worker owns admission changes; Worker3 must not alter credentials/security.
3. FormalCheckoutSourceContracts provides exact decimal money/source-path facts; FormalQuoteRoomProducer and FormalQuoteSelectionResolver remain the formal pricing authority.
4. v3smt/src/store-kernel-port.ts and state-authority.ts provide existing durable transport metadata. Keep that outbox and its readback-first semantics.
5. v3smt/src/order-operations-domain.ts already validates canonical list/detail and has createMfpOrderOperationsReadAdapter. Web needs transport, not a new history store.
6. V2 Web worker/proxy and SMM intake are transport/retry references only. v2local/src/runtime/smm-web-acceptance-intake.ts:144 introduces a 1500ms interval; do not adopt that polling.
7. Do not wire v2local/src/runtime/local-runtime.ts as a parallel writer: line 369 persists mfk.v2local.runtime.v1 in localStorage, and line 1482 creates its own MFK identity/display sequence from supplied totals. That is different from Room's formal ORDER/PAYMENT path.
8. SmmLanHost.java:53 only exposes /smm/v1/request. MainActivity.java:394 forwards it to window.__MFK_SMM_LAN_HANDLE__, not FormalBusinessCommandBridgeController. No production HTTP V3 formal adapter was found.

## Concrete next patch and ownership request

First independent functional slice: published Admin data→current Web MFP catalog, no transactions.

Proposed NEW files:
- v3smt/src/admin-catalog-adapter.ts
- v3smt/src/admin-catalog-adapter.test.ts
- v3smt/src/catalog-read-binding.ts

Required shared integrations, parent must assign or serialize:
- v3smt/src/ordering-runtime.tsx (consume published catalog read binding)
- v3smt/src/ordering-domain.ts (truthful Admin source provenance; overlaps combo worker)
- v3smt/src/ordering-selector.ts if selector reuse needs a source overload
- v3smt/src/sync-binding.ts and source freshness display only if replacing its unavailable runtime binding; parent must define the retained source contract first

Behavior: consume the existing published read DTO; preserve product/category/option/pool/choice/default/image identities; map configured facts without calculating formal total; preserve LKG on fetch failure; use existing startup/reconnect/foreground/doorbell/manual lifecycle, no interval. No preview fallback, synthetic HeadSeq, new authority, or canonical order cache.
This patch closes the first data break only. It must not be labelled full Web POS.

Subsequent smallest transaction slice, after parent identifies the shared formal host endpoint:
- NEW v3smt/src/formal-business-web-transport.ts and focused tests implementing existing MfpFormalCheckoutAuthority/MfpStoreKernelTransport/MfpOrderOperationsReadPort DTOs.
- Select those adapters in checkout-runtime.ts, order-operations-runtime.tsx and the formal command binding currently in security-runtime.ts; coordinate those files with the simple-login worker.
- Reuse CHECKOUT_PAYMENT_CONFIRM and canonical receipt/list/detail; no pricing, Order or Payment writer changes.
- Add pending-submission resume through the existing bounded outbox, with exact same submission ID and readback-first flow, after parent assigns state-authority/store-kernel-port/checkout UI ownership.

## Parent decision required: no-APK authority hosting

The existing V3 formal Kernel is concretely Android Room: StoreKernelDatabase.java:30 names morefun_store_kernel.db; :57 opens it through Room.databaseBuilder; MainActivity:161 opens the formal bridge. Public V3 is static browser assets with native-only bindings.
Thus a LAN adapter to that host is useful but still depends on an APK elsewhere. It does not fulfill Owner's no-mandatory-APK decision. Merely renaming PUBLIC_ACCEPTANCE or removing the mode check cannot make an authority exist.

Minimum options for parent/Owner implementation selection:
A. Expose the current Room formal router to Web as an interim transport slice. Preserves one authority, but APK-host dependency remains and no-APK requirement stays open.
B. Authorize a non-APK host adapter/port of the existing single Kernel, with one explicitly selected authority and preserved persistence contract. Can meet the established product requirement but is not a frontend-only patch and needs bounded architectural/file ownership.
If an already-authorized non-APK formal host exists outside this source, parent can supply its contract and exact source instead.
Recommendation: identify the selected non-APK formal host before claiming full Web completion; proceed with the catalog slice independently. Do not ask Owner to reconsider the already-approved Web product requirement, and do not choose V2 localStorage as a second core.

## Minimal functional verification

Planned catalog patch:
- Published snapshot→same product/category/option/default/pool/choice/image identities.
- Exact decimal fact conversion, no hidden price/default/availability fabrication.
- Required/min/max/default semantics survive into current ordering intent.
- Updated publication refreshes UI; failed read preserves LKG; no polling.
- No synthetic revision→HeadSeq conversion.

Planned transaction adapter:
- Quote→one cash payment-confirm command→same canonical order/display/submission/money in list/detail.
- Lost reply→read same submission→one receipt/one ORDER/one PAYMENT.
- Reload with pending outbox→same submission readback before any submit.
- Menu change does not reprice historical order.
- No print carrier still permits ordering/payment/history.

Android/Room execution, live Web operation and physical printing were not verified in this source audit.

## Authorized three-file implementation follow-up

The parent subsequently assigned only these three new files and explicitly authorized ordinary offline functional tests, including one retry of the four previously blocked regression files. The shared ordering runtime/domain and all native authority files remain untouched.

Branch: work/worker3-web-mfp-published-catalog.
Baseline: 4ebc70dcc1f1bb74647440e5658d364611fe2c2e.
Local commit: 1d1fd2b2d6f789299cd096c799c5be89ef270026 (three new files, 447 insertions). Working tree is clean after commit; nothing was pushed.
Portable git-format-patch: reports/worker3-patch/0001-Add-published-Admin-catalog-adapter-for-MFP-Web-wiri.patch.
Patch SHA-256: eef72c2803fce8fe607e3cc837ad905392708e93bfcda3800ab69dba6f8c5ca3.

Delivered files:
- v3smt/src/admin-catalog-adapter.ts: projectPublishedMfpCatalog(input, storeId) validates the existing published Admin readback and maps category/product/option/default/media/combo pool/group/band/choice identities into the current ordering leaf types. Published money uses exact decimal-to-minor conversion and the existing native fact-ID derivation; the mapper does not calculate a formal quote total. It preserves publishedAt/revision/sourceRevision/fingerprints without inventing appliedSeq, HeadSeq or a checkpoint.
- v3smt/src/catalog-read-binding.ts: createMfpPublishedCatalogHttpReader uses the existing GET /api/admin-browser/active route and caller-provided admission headers. createMfpCatalogReadBinding exposes readCatalog/getSnapshot/subscribe, coalesces active reads (including synchronous subscriber reentry), orders freshness by publishedAt, and retains the last good in-memory catalog on read/mapping failure. No timer, automatic business retry or new persistence is added.
- v3smt/src/admin-catalog-adapter.test.ts: 22 focused functional cases for published source provenance, exact facts/defaults/options/media/combos, unavailable prices, inactive entities, read failures, publication freshness, read coalescing and the existing HTTP contract.

Configured active entities map to their catalog availability; operational stock/capacity is not supplied by this Admin envelope and remains an existing authority integration gap. Base prices that cannot be represented remain priceReady=false with null money; unsupported linked option/band/choice facts fail the mapping and retain LKG instead of rounding or fabricating facts. Explicit defaults are preserved; absent required defaults remain unselected.

Completed verification:
- The explicitly authorized four-file retry passed: 4 files, 53 tests.
- Final combined command: npm test -- src/admin-catalog-adapter.test.ts src/ordering-selector.test.ts src/checkout-native-integration.test.ts src/order-operations-read-adapter.test.tsx src/store-kernel-submission-snapshot.test.ts. Result: 5 files, 75 tests passed, including all 22 new cases. These are offline fixture/adapter regressions, not deployed or Android execution.
- npm run typecheck: passed (tsc --noEmit).
- Red-first evidence: the initial focused tests failed against unimplemented exports; the synchronous subscriber regression separately failed with two reads before the single-flight registration fix. Both are now green.
- No security-only suite, live configuration/order/payment action, push, merge, deployment or OTA was run.

### Separate integration proposal for parent/Worker1 coordination

1. In ordering-domain.ts, permit the truthful published Admin source alongside MfpOrderingProjectionIdentity. DraftLine.sourceProjection must accept the same provenance union. Do not cast Admin publication into a checkpoint or manufacture appliedSeq/appliedAt/projectionHash.
2. In ordering-runtime.tsx, consume this binding's stable snapshot/readCatalog through the already-authorized startup/foreground/reconnect/manual/doorbell lifecycle. The mapper already supplies the current ordering leaf types, so it need not round-trip through synthetic checkpoint entities. No interval is needed.
3. The caller owns the existing published-read admission headers. Parent's login/Admin worker must supply the approved browser admission route; this patch neither picks credentials nor changes security settings.
4. Persistent catalog LKG needs a coordinated shape in the existing projection/persistence layer if required; this new binding is intentionally only in-memory. No additional database was created.
5. Formal quote, CHECKOUT_PAYMENT_CONFIRM, canonical receipt/list/detail, reload recovery and optional printing remain the later transport/runtime slice after the parent selects the actual shared formal host. The frontend patch does not resolve the no-APK hosting decision described above.
6. This mapper targets the exact baseline's leaf interfaces. Reconcile Worker1's combo-child option intent/leaf changes when integrating; the baseline combo-choice type does not carry child option selections, and this patch does not independently define them.

This is a reviewable adapter foundation for the first missing wiring, not a completed Web POS operating path. No runtime consumes it until the parent coordinates shared-file ownership.
