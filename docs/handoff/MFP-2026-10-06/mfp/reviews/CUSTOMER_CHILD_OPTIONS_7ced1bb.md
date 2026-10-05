# Independent Customer child-option functional review

**ACCEPT for the bounded UI change at exact SHA `7ced1bb050681119668e5e868dca168abbd34551`.** Base: `ce790390d7683180792f88f77fad2bc96e28b2d1` / PR668. The reviewer did not author this Customer patch. This is local source/fixture acceptance, not deployment or approval of later revisions.

## Reviewed files

- v3customer/src/ordering-screens.tsx
- v3customer/src/customer-child-options.ts
- v3customer/test/customer-child-options.checks.mjs
- v3customer/test/customer-child-options.spec.ts

Review ran from an isolated exact-SHA snapshot with exact contracts and actual V2/V3 Admin projection sources. Product source was unchanged. Four files matched their Git blobs after archive line-ending conversion. Build identity reported this exact source SHA with sourceDirty=false, build ID 453c7fa7409d2121246a7139c8b8463358989033409d818299046c600f440a36.

## Results

| Functional verification | Result |
| --- | --- |
| Existing actual producer/option contract cases | 9 PASS |
| New child helper cases | 6 PASS |
| Existing Customer connection/draft/receipt cases | 9 PASS |
| Independent tuple/minimum/duplicate-product/ordinary-option edge cases | 4 PASS |
| Chrome mobile 390×844 and desktop 1280×900 | 2 cases PASS, four screenshots |
| Typecheck / build | PASS / PASS |

The claimed 24 checks were reproduced as 9+6+9. Four screenshots are not four independent browser tests. No new product gate or security-only suite was added. Existing hero artwork was deliberately blocked in the fixture; its appearance is not production artwork certification.

Observed functional behavior:

- Full poolId/groupId/subPoolId/choiceId tuple isolates each child, including identical product/local IDs in MAIN and ADDON. Independent edge cases varied all four dimensions.
- Defaults apply to omitted sets/top-level empty grouped list. Explicit per-set empty remains cleared. Required clear disables Add; selecting an available option restores completion. MULTI max is enforced; independent min=2 stays incomplete at one and valid at two. Zero maximum remains empty. New child SINGLE replaces one selection even when numeric max=2.
- Main NORMAL + addon ALT: 4000 + (100+50+200) + (300+25+500) = 5175 per unit; quantity 2 = **HK$103.50**. Nested options remain separate and root ordinary optionSelections is empty. No child standalone base or duplicated surcharge.
- Reversed main ALT/addon NORMAL preserves independent lists and the same unit. Ordinary standalone ALT remains unit 10500, quantity 2 total 21000.
- Two addon instances of the same product/choice in different subpools retain NORMAL/ALT separately: unit 5700, quantity 2 total 11400.
- Actual Chrome Add stores quantity 2, MAIN/ADDON and NORMAL/ALT; reload preserves the exact cart object and HK$103.50. Desktop optional defaults, maximum-disabled choice, optional/required clear and nested explicit empty were verified.

## Functional finding inherited at the reviewed SHA

P2: ordinary main controls infer single mode from numeric max only. With selection SINGLE, maxSelections=2 and default NORMAL, clicking ALT via the existing ordinary toggle produces [NORMAL,ALT], makes validation false and temporarily disables Add until the previous choice is removed. New child controls correctly replace it. v2customer/src/selection.ts is unchanged from base to reviewed SHA; this is not a new child-control blocker.

Smallest follow-up is consistent effective SINGLE handling in ordinary role/toggle. Compare this exact-SHA finding against the separately maintained final Customer code before patching; later ordinary selection/reorder changes were not reviewed here. No subsequent revision is accepted by this report.

Jar line editing is deferred. Reload persistence works; full nested option labels/re-editing are not exposed by the Jar summary. Server admission remains unbound. Synthetic readSnapshot/local draft quotes/browser storage do not prove formal server quote, canonical order/payment or production checkout.

## LOCAL TEST / NOT DEPLOYED screenshots

![Addon Alternative and local quantity-two amount](assets/customer-child-options-mobile.png)

![Independent main Normal](assets/customer-child-options-main.png)

![Desktop defaults, clear and completion](assets/customer-child-options-desktop.png)

![Saved local cart after reload](assets/customer-child-options-jar.png)
