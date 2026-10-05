> Baseline matrix prepared before PR664; historical pending statements are superseded by exact-candidate reports and README.

# Worker 2 independent functional review — MFP combo child options

Status: acceptance cases prepared; exact Worker 1 candidate has not been supplied or tested.

## Grounding and isolated source

- Only repository: `Pantonyeung/mfk`.
- Fresh remote main and isolated checkout HEAD: `4ebc70dcc1f1bb74647440e5658d364611fe2c2e`.
- PR #663 is MERGED; merge SHA equals this main baseline. #660 remains OPEN.
- Controlling work instruction freshly read: https://github.com/Pantonyeung/mfk/issues/660#issuecomment-5997722459.
- Checkout: `<original-isolated-review-path>`.
- Read root `AGENTS.md`, `COMMANDER_CURRENT.md`, `HANDOFF_CURRENT.md`, `docs/control/MFK_CHANGE_CONTROL.md`, controlling Owner final crosswalk and canonical quote-selection handoff. No nested AGENTS.md or `.agents` directory was present in this fresh checkout. Earlier handoff scopes in repository documents are historical relative to the supplied latest Owner instruction and #660 WORK 01.
- Product tracked files changed by this reviewer: none. No live transactions, security-only tests, guards, product repairs, credential changes, push, merge, deployment, or OTA.

## Source-confirmed gaps on main

1. `FormalQuoteSelectionResolver.java:158` admits only the old flat combo identity fields. At line 194 it rejects every selected PRODUCT child with attached option sets using `FORMAL_QUOTE_COMBO_COMPONENT_OPTIONS_UNSUPPORTED`. The real pure resolver remains the appropriate pricing implementation detail; reuse its existing ordinary-product option method.
2. `v3smt/src/ordering-domain.ts:124` and `:166` have no child option selections. `comboLine` checks child availability and adds band/choice deltas, but never validates or prices child option selections. `ordering-workspace.tsx:112` has no child option controls.
3. `selectedComboChoices` and ComboEditor state are keyed by `groupId` alone. Canonical/native fixtures allow identical local group/band/choice IDs in distinct pools. The acceptance case must independently select the same product in `main/g1/b1/ch1` and `addon/g1/b1/ch1`, keeping different options. Passing a one-child case cannot prove identity preservation.
4. `FormalQuoteRoomProducer.java:145` already stores resolved combo selections in the normalized intent; this is the existing frozen path. `FormalCheckoutCommitFactory.java:318` stores that normalized intent with the formal order. Its `canonicalItems` deliberately emits basic item fields; history enriches from the persisted normalized intent.
5. `FormalCanonicalOrderReadProducer.java:46`, `:454` and `:244` currently retain/serialize only flat combo identity; nested options would be dropped from history. `v3smt/src/order-operations-domain.ts:24` also has no nested option DTO, and its validator does not validate child options. Both list/detail readback paths need functional coverage.

## Minimal synthetic acceptance matrix

Use the existing canonical fixture: combo base HK$50; each of two children has band +HK$2 and choice +HK$1. Both children reference `p1`; its standalone HK$50 and standalone service adjustment are not combo charges. Linked `milk` options: oat +HK$2, soy +HK$3; default oat; SINGLE required/min1/max1. Quantity 2.

| Case | Expected result |
|---|---|
| Both children omit set selections; configured default oat | Native normalized children each retain oat; unit 6000 minor, line 12000; full distinct child tuples and separate option evidence retained. |
| Required set, no configured defaults | Missing child selection blocks formal quote with existing option-cardinality behavior; no invented selection. |
| Required set has default; explicit empty selection | Empty overrides default and fails cardinality. |
| Optional min0 child explicitly empty, other child omitted | First child stays empty; second applies oat default; unit 5800. |
| MULTI min2/max2 with oat+soy defaults | Boundary valid; unit 6600. One selection fails min; three selections with a third configured option fail max. The supplied native vectors cover below-min and SINGLE above-max with the existing two-option fixture. |
| Main child soy, addon child oat, same local IDs/product | Choices and nested options remain independent; unit 6100, line 12200. Default is replaced, never appended. |
| Combo takeaway policy +HK$1 with no other combo service adjustment | Unit 6100 and line 12200 with two oat defaults; combo surcharge once per combo unit. Child standalone base/service prices are excluded. |
| Draft edit, quantity change, service-mode change, reconcile | Child options survive unchanged when facts are unchanged; price/availability changes mark revalidation through the existing flow. Reopening editor retains selections. |
| Frozen native normalized snapshot | Mutating caller arrays after resolution cannot change resolved selections; formal order retains exact original child tuples, options and amounts. |
| Frozen durable order/history | Create a synthetic order through existing Room quote/confirm; reopen/read both list and detail, then change/remove catalog option facts. Persisted selections and money remain original, with no reprice from current catalog. |
| Ordinary options and plain combo regressions | Existing default/override/required/min/max/quantity tests stay green. Plain combo unit5600 and ordinary product default5200. LABEL/NONE choices remain option-free. |

The independent native harness is outside the product checkout and uses the natural nested `comboSelections[].optionSelections` shape. If Worker 1 chooses another explicitly documented intent shape, adapt only fixture construction after reviewing that exact SHA; preserve expectations.

## Executed baseline evidence

1. `python .github/scripts/test_native_quote_selections.py`: PASS 66 native resolver assertions on exact baseline. Actual resolver and source-money contract compiled; explicit two-constant Admin stub only. No Room/Android/live-data execution.
2. From `v3smt`, `node node_modules/vitest/vitest.mjs run src/ordering-domain.test.ts src/ordering-selector.test.ts src/store-kernel-submission-snapshot.test.ts --pool=threads --maxWorkers=1 --no-file-parallelism`: 3 files, 38 tests PASS on exact baseline.
3. Independent `python review/run_native_acceptance.py review-main`: 2 ordinary/plain regression cases PASS, 10 new child-option acceptance cases FAIL on exact baseline. Failures reproduce unsupported child sets and rejected nested intent fields. This is expected functional RED on main, not a candidate result.
4. Existing functional native transport history-list case, filtered with `-t 'preserves canonical money/options/combo snapshot'`: 1 test PASS, 15 skipped. It uses a synthetic native bridge and the existing flat snapshot; it does not prove new child options or Android persistence.

## Smallest candidate verification commands

Verify exact candidate `git rev-parse HEAD` before every group of runs; retain base-to-candidate changed filenames. Fetch/check out the supplied exact SHA into another isolated checkout without changing this baseline or existing dirty work.

```powershell
# Existing pure native behavior plus new independent vectors
$env:PATH = 'C:\Program Files\Android\Android Studio\jbr\bin;' + $env:PATH
python .github/scripts/test_native_quote_selections.py
python <original-isolated-review-path> <exact-candidate-checkout>

# In candidate v3smt: ordinary options, mapping and deep snapshot behavior
node node_modules/vitest/vitest.mjs run src/ordering-domain.test.ts src/ordering-selector.test.ts src/store-kernel-submission-snapshot.test.ts --pool=threads --maxWorkers=1 --no-file-parallelism

# In candidate v3smt: only existing functional list-preservation transport case
node node_modules/vitest/vitest.mjs run src/formal-business-native-transport.test.ts -t 'preserves canonical money/options/combo snapshot' --pool=threads --maxWorkers=1 --no-file-parallelism
```

Add only the candidate's specific child-option UI/transport/history cases after inspecting its changed files. Do not run the security-only cases in that transport file. A fixture/native bridge mock does not execute the Store Kernel.

For actual synthetic durable quote/confirm/history, use the existing Android/Room test classes, filtered to the new combo-child cases and retained ordinary-product cases:

```text
gradle :app:testDebugUnitTest -x verifySmtWebBundle --tests '*FormalCheckoutRoomPricingProducerTest' --tests '*FormalCheckoutPaymentConfirmIntegrationTest' --tests '*FormalCanonicalOrderReadProducerTest' --tests '*FormalCanonicalOrderListRoomTest' --no-daemon
```

This is a planned command only. Gradle is not on PATH and this checkout has no Gradle wrapper. JBR21 exists and the pure Java vectors execute; Android/Room has not been run by Worker 2. Resolve an available toolchain before claiming durable execution. Full class filters may be narrowed further to the actual candidate method names.

## Remaining gaps / handback

- Worker 1 exact candidate SHA/branch is pending. No candidate PASS is claimed.
- New native defaults/cardinality/price vectors reproduce the gap; UI editing, native quote->confirm->durable history and frozen history after catalog changes still need exact-candidate execution.
- Browser interactions and Android/Room persistence are not proven by baseline pure tests.
- Parent owns release coordination. This reviewer does not deploy independently.
