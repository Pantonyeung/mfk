> Historical exact-source functional review, sanitized for repository handoff. Counts belong to the stated source SHA. Original local commands are historical; use ../RUNNING.md for portable commands. See ../README.md for the current combined verdict and remaining gaps.

# Worker 2 independent exact-candidate functional review

## Decisions

- **ACCEPT — Combo Child Options**, exact candidate `b2b8be7c23998838f64bba221508cc79a71959d0`, PR #664, branch `work/mfp-combo-child-options-worker1-20261005`, base `4ebc70dcc1f1bb74647440e5658d364611fe2c2e`. No functional rejection was found in this bounded change.
- **ACCEPT — published Admin catalog adapter only**, exact candidate `1d1fd2b2d6f789299cd096c799c5be89ef270026`, branch `work/worker3-web-mfp-published-catalog`, exact parent `4ebc70dcc1f1bb74647440e5658d364611fe2c2e`. This does not certify a wired Web MFP UI/runtime or transaction host.

No deployment/merge/OTA/live transaction was performed. These are functional source-review decisions for the specified candidates, not deployment evidence or release actions.

## Combo identity and scope

Fresh GitHub PR readback and isolated checkout both identify exact `b2b8be7c23998838f64bba221508cc79a71959d0`. The live PR base is the declared baseline. Author evidence #660/comment5998563029 was read as author evidence and then independently rerun where stated below.

The exact PR diff contains 13 paths:

1. `.github/mfk-change-manifest.json`
2. `carrier/android/app/src/main/java/com/morefunos/smt/storekernel/business/FormalCanonicalOrderReadProducer.java`
3. `carrier/android/app/src/main/java/com/morefunos/smt/storekernel/business/FormalQuoteSelectionResolver.java`
4. `carrier/android/app/src/test/java/com/morefunos/smt/storekernel/FormalComboChildOrderRoomTest.java`
5. `carrier/android/app/src/test/java/com/morefunos/smt/storekernel/business/FormalCanonicalOrderReadProducerTest.java`
6. `carrier/android/app/src/test/java/com/morefunos/smt/storekernel/business/FormalQuoteSelectionResolverTest.java`
7. `docs/handoff/MFP_COMBO_CHILD_OPTIONS_WORKER1_2026-10-05.md`
8. `v3smt/src/combo-child-options.test.tsx`
9. `v3smt/src/order-operations-domain.ts`
10. `v3smt/src/order-operations-workspace.tsx`
11. `v3smt/src/ordering-domain.test.ts`
12. `v3smt/src/ordering-domain.ts`
13. `v3smt/src/ordering-workspace.tsx`

The source reuses the existing native ordinary-product option resolver for child options. Child option evidence includes pool/group/band/choice/product/set/option identity. Existing native quote/checkout writers and database schema remain unchanged. Current UI inputs retain independent pool/group keys and child selections through edit/rebuild/reconcile. Native history decodes and serializes captured nested selections; history UI renders those captured facts without consulting the latest menu. No polling, second engine/database/authority, or credential setting change was found in the diff.

## Independently executed combo evidence

All tests below executed against exact `b2b8be7c23998838f64bba221508cc79a71959d0` in `task-2/review-combo`.

| Check | Actual result |
|---|---|
| Unchanged independent Worker 2 Java cases via `python review/run_native_acceptance.py review-combo` | **12 PASS, 0 FAIL**. The same files previously produced 2 PASS / 10 FAIL on exact main. Defaults, missing required/defaults, explicit-empty overrides, optional empty, MULTI boundary, min/max failures, same product/local IDs in different pools with different options, +HK$1 once, detached snapshot, plain combo and ordinary-product regression all pass. |
| `python .github/scripts/test_native_quote_selections.py` | **89 resolver assertions PASS**. Actual resolver/source-money contract; explicit two-constant Admin stub. Pure Java, not Android/Room. |
| Six focused V3 ordering/child UI/history/workspace/checkout/selector/submission suites | **75 tests PASS in 6 files**. |
| Functional transport case filtered by `preserves canonical money/options/combo snapshot` | **1 PASS, 15 skipped**; synthetic native bridge only. No inherited guard cases executed. |
| TypeScript `tsc --noEmit` | **PASS**, exit 0. |
| Actual Gradle/Robolectric `FormalComboChildOrderRoomTest` | **1 PASS**, XML failures0/errors0. Formal quote -> current pricing validation -> existing checkout factory/coordinator -> durable order/payment -> remove option section/change catalog price/mutate caller -> close/reopen database -> list/detail retain identity, original money, main soy/addon oat and ordinary-product oat. |
| Actual Gradle `FormalCanonicalOrderReadProducerTest` | **12 PASS**, XML failures0/errors0. |

Executed V3 command, from candidate `v3smt`:

```text
node node_modules/vitest/vitest.mjs run src/ordering-domain.test.ts src/combo-child-options.test.tsx src/ordering-workspace.test.tsx src/checkout-domain.test.ts src/ordering-selector.test.ts src/store-kernel-submission-snapshot.test.ts --pool=threads --maxWorkers=1 --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit
node node_modules/vitest/vitest.mjs run src/formal-business-native-transport.test.ts -t "preserves canonical money/options/combo snapshot" --pool=threads --maxWorkers=1 --no-file-parallelism
```

Executed Gradle arguments, from candidate `carrier/android`, using existing JBR21, Android SDK and cached Gradle9.3.1:

```text
:app:testDebugUnitTest -x verifySmtWebBundle --offline --console=plain --tests '*FormalComboChildOrderRoomTest' --tests '*FormalCanonicalOrderReadProducerTest' --no-daemon --max-workers=1 -Dorg.gradle.jvmargs="-Xmx384m -XX:MaxMetaspaceSize=256m"
```

Gradle **BUILD SUCCESSFUL**, 30 tasks executed. Synthetic persistent test DB only; no live shop transactions. Test XML evidence:

- `review-combo/carrier/android/app/build/test-results/testDebugUnitTest/TEST-com.morefunos.smt.storekernel.FormalComboChildOrderRoomTest.xml`
- `review-combo/carrier/android/app/build/test-results/testDebugUnitTest/TEST-com.morefunos.smt.storekernel.business.FormalCanonicalOrderReadProducerTest.xml`

Reviewer did not repeat author browser-click evidence or the production build. UI evidence here is the executed domain/edit/reconcile and static-rendering functional suites plus source review. Device kill/reboot, physical printing, live Admin binding and non-WALK_IN flows are not certified by this bounded change. They are recorded limits, not new gates added to this acceptance.

## Adapter identity and scope

Source checkout HEAD and branch were read directly from `the assigned exact source checkout`; its exact parent is the stated baseline, and only these three files were added:

- `v3smt/src/admin-catalog-adapter.ts`
- `v3smt/src/admin-catalog-adapter.test.ts`
- `v3smt/src/catalog-read-binding.ts`

Independent checkout `task-2/review-adapter` is exact `1d1fd2b2d6f789299cd096c799c5be89ef270026`. The supplied portable patch matches that commit's stable patch ID `0b87f57ee4031d108a3734f763e5e3de6c40d14e`; patch raw SHA256 is `eef72c2803fce8fe607e3cc837ad905392708e93bfcda3800ab69dba6f8c5ca3`. The remote branch lookup returned no published branch at the time of review; identity is verified from the assigned local commit/portable patch, not claimed remote publication.

Source was checked against the actual current Admin route in `v3admin/worker.ts:1750`, its `browserSafeAdminActiveReadback` producer, canonical envelope contract, formal product/options/combos source and existing native decimal contract. Published decimal conversion retains exact signed minor amounts and the existing native fact identity scheme. optionCenter takes precedence over its legacy mirror; defaults come from productLinks without inventing missing required selections. Distinct base/service/band/choice facts remain separate. Source provenance retains the Admin publication tuple without manufacturing Store Kernel sequences. Binding coalesces concurrent reads, uses publication time for freshness, preserves LKG and exposes failure; source contains no timers or business polling.

## Independently executed adapter evidence

- Candidate suite `node node_modules/vitest/vitest.mjs run src/admin-catalog-adapter.test.ts --pool=threads --maxWorkers=1 --no-file-parallelism`: **22 PASS**.
- Independent `node --experimental-strip-types review/adapter/worker2-adapter-functional.mjs`: **8 PASS, 0 FAIL**.

Independent cases use the actual production `createMfkAdminConfigEnvelope` -> `browserSafeAdminActiveReadback` output, rather than a hand-written readback wrapper. They cover:

1. Actual producer compatibility, exact source provenance and unchanged input.
2. Exact signed facts, authoritative optionCenter and a deliberate partial required default (min2/max2 with one configured default; no invented second choice).
3. Inactive products, unready base price and distinct combo child/band/service facts.
4. Detached immutable nested mappings.
5. Shared concurrent promise, transport failure preserving LKG, explicit recovery and later publication despite lower revision number.
6. Mapping failure preserving LKG and successful subsequent read.
7. Refresh requested synchronously at read completion coalesces active work, then releases for a later read.
8. Existing HTTP GET path receiving the actual produced readback with no writes.

This adapter is an isolated read/mapping capability. UI/runtime binding, operational capacity/sold-out reads and a public Web transaction host remain outside its implemented files. No full-Web, runtime, live-data or deployment PASS is claimed.

## Artifact preservation and remaining work

Reviewer changed no tracked product source in either candidate or Worker 3's original source. Build caches/results are local generated files in the independent checkout. Original independent combo artifacts were preserved byte-for-byte:

- `review/native/Worker2ComboOptionsAcceptance.java`: SHA256 `a48632055781f23a21746637678c69327d4fc0880ce939b61134b08fc6eda06b`
- `review/run_native_acceptance.py`: SHA256 `cb3a597bd7a7f1eaf560d573f2709f345b78d2f9b16d0ba830d23ddfe63c9826`
- `review/WORKER2_COMBO_OPTIONS_ACCEPTANCE.md`: SHA256 `9830699dd85f1962e397e571743d58622e028c1a89e08d26e634520cd33fc127`

New reviewer deliverables are this report and `review/adapter/worker2-adapter-functional.mjs`. No remaining functional blocker was found for the two bounded candidates. Parent retains integration/release ownership; no new product gate or security-only test is introduced.
