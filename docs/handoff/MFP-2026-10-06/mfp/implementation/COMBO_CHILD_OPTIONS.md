# MFP Combo Child Options — implementation handoff

Source: `b2b8be7c23998838f64bba221508cc79a71959d0` / [Draft PR664](https://github.com/Pantonyeung/mfk/pull/664). Base: `4ebc70dcc1f1bb74647440e5658d364611fe2c2e`. **Source and functional-test evidence; not deployed.**

## Result and retained authority

`comboSelections[].optionSelections` reuses the existing `{optionSetId, optionIds}` representation. Native FormalQuoteSelectionResolver calls its same ordinary-product option resolver for each PRODUCT child using current Admin optionCenter/productLinks facts. It resolves required/default/SINGLE/MULTI/min/max, linked membership and selected-option availability rather than returning FORMAL_QUOTE_COMBO_COMPONENT_OPTIONS_UNSUPPORTED.

Defaults apply to omitted sets; an explicit per-set empty selection remains an override. A child `optionSelections: []` omits all sets and therefore permits configured defaults. Each selected child option contributes its adjustment once per child per combo unit. Quantity multiplies the final unit once. A child's standalone base/service price is not added to the combo.

Identity/evidence remains scoped by pool/group/subPool/choice/product/set/option. Identical products and repeated local IDs in different pools retain independent options. Frontend input uses mfpComboGroupKey(poolId,groupId); legacy groupId-only input remains compatible. Nested options are not flattened into ordinary root-line options.

The existing quote producer already captures normalized selections; the existing checkout factory stores that frozen intent. Neither writer is replaced. Canonical history DTO/producer preserves child selections in list/detail serialization and the UI reads captured identity/options without a current-menu lookup. Legacy absent nested facts remain absent. No database/schema, second authority, polling or deployed credential/settings change.

## Functional evidence

- Pure native resolver: 89 assertions across ordinary/plain selections, child defaults/override/empty, required/no-default, SINGLE/MULTI min/max, scoped identity, service/quantity and captured selections. This pure resolver exercise is separate from Android/Room execution.
- FormalComboChildOrderRoomTest: synthetic Room quote -> canonical pricing validation -> existing checkout factory/coordinator order/payment commit -> catalog/option mutation -> close/reopen -> unchanged identity, money and nested selections in list and detail. Ordinary options in the same order survive. Payment amount 17400 minor; combo unit 6100 quantity 2, ordinary unit 5200.
- FormalCanonicalOrderReadProducerTest: 12 PASS, including immutable snapshot/JSON retention, malformed present facts and legacy absent facts. Relevant existing Room quote/default/combo tests and native compilation passed.
- V3 MFP: 75 functional tests PASS across domain, combo editor/history, workspace, checkout, selector and deep submission snapshot. Focused canonical history transport: 1 PASS / 15 skipped. Final rendering-message-key correction: 9 relevant combo/workspace tests PASS, typecheck and build PASS.
- Local Chrome using real ComboEditor and the synthetic fixture: same product in main/addon, main Soy/addon Oat, quantity 2 gives 12200 minor; save/reopen preserves distinct options. Explicit required empty remains INCOMPLETE with checkoutReady=false after reopen.

These checks are not a deployed/live order, physical receipt or device reboot certification. Final evidence is reported; environment/tool transcripts are intentionally omitted. An early broad transport run included inherited guard cases before the run was narrowed to the one relevant history case; no security source was changed, and no such suite was rerun for this archive.

## Friendly history labels — remaining gap

The root combo displayName is captured. Child product/choice and option display names are not captured; the present renderer shows frozen product/option IDs. Pure rendering cannot honestly reconstruct friendly labels from these facts. The smallest read-only change is separate numbered child rows, counts and expandable captured IDs. Complete labels need a separately reviewed quote-time snapshot field, read DTO and renderer change, preserving money/IDs and a legacy fallback. Do not query today's menu or reprice history.

Live Admin binding, a no-APK host, non-WALK_IN channels, per-option quantities beyond unique quantity-one IDs, actual process-kill/reboot and physical printing are outside this bounded result.

## Changed candidate files (13)

- [`.github/mfk-change-manifest.json`](https://github.com/Pantonyeung/mfk/blob/b2b8be7c23998838f64bba221508cc79a71959d0/.github/mfk-change-manifest.json)
- [`carrier/android/app/src/main/java/com/morefunos/smt/storekernel/business/FormalCanonicalOrderReadProducer.java`](https://github.com/Pantonyeung/mfk/blob/b2b8be7c23998838f64bba221508cc79a71959d0/carrier/android/app/src/main/java/com/morefunos/smt/storekernel/business/FormalCanonicalOrderReadProducer.java)
- [`carrier/android/app/src/main/java/com/morefunos/smt/storekernel/business/FormalQuoteSelectionResolver.java`](https://github.com/Pantonyeung/mfk/blob/b2b8be7c23998838f64bba221508cc79a71959d0/carrier/android/app/src/main/java/com/morefunos/smt/storekernel/business/FormalQuoteSelectionResolver.java)
- [`carrier/android/app/src/test/java/com/morefunos/smt/storekernel/FormalComboChildOrderRoomTest.java`](https://github.com/Pantonyeung/mfk/blob/b2b8be7c23998838f64bba221508cc79a71959d0/carrier/android/app/src/test/java/com/morefunos/smt/storekernel/FormalComboChildOrderRoomTest.java)
- [`carrier/android/app/src/test/java/com/morefunos/smt/storekernel/business/FormalCanonicalOrderReadProducerTest.java`](https://github.com/Pantonyeung/mfk/blob/b2b8be7c23998838f64bba221508cc79a71959d0/carrier/android/app/src/test/java/com/morefunos/smt/storekernel/business/FormalCanonicalOrderReadProducerTest.java)
- [`carrier/android/app/src/test/java/com/morefunos/smt/storekernel/business/FormalQuoteSelectionResolverTest.java`](https://github.com/Pantonyeung/mfk/blob/b2b8be7c23998838f64bba221508cc79a71959d0/carrier/android/app/src/test/java/com/morefunos/smt/storekernel/business/FormalQuoteSelectionResolverTest.java)
- [`docs/handoff/MFP_COMBO_CHILD_OPTIONS_WORKER1_2026-10-05.md`](https://github.com/Pantonyeung/mfk/blob/b2b8be7c23998838f64bba221508cc79a71959d0/docs/handoff/MFP_COMBO_CHILD_OPTIONS_WORKER1_2026-10-05.md)
- [`v3smt/src/combo-child-options.test.tsx`](https://github.com/Pantonyeung/mfk/blob/b2b8be7c23998838f64bba221508cc79a71959d0/v3smt/src/combo-child-options.test.tsx)
- [`v3smt/src/order-operations-domain.ts`](https://github.com/Pantonyeung/mfk/blob/b2b8be7c23998838f64bba221508cc79a71959d0/v3smt/src/order-operations-domain.ts)
- [`v3smt/src/order-operations-workspace.tsx`](https://github.com/Pantonyeung/mfk/blob/b2b8be7c23998838f64bba221508cc79a71959d0/v3smt/src/order-operations-workspace.tsx)
- [`v3smt/src/ordering-domain.test.ts`](https://github.com/Pantonyeung/mfk/blob/b2b8be7c23998838f64bba221508cc79a71959d0/v3smt/src/ordering-domain.test.ts)
- [`v3smt/src/ordering-domain.ts`](https://github.com/Pantonyeung/mfk/blob/b2b8be7c23998838f64bba221508cc79a71959d0/v3smt/src/ordering-domain.ts)
- [`v3smt/src/ordering-workspace.tsx`](https://github.com/Pantonyeung/mfk/blob/b2b8be7c23998838f64bba221508cc79a71959d0/v3smt/src/ordering-workspace.tsx)
