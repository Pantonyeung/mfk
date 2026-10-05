# MFP Combo Child Options — Worker 1 review handoff

Base: `4ebc70dcc1f1bb74647440e5658d364611fe2c2e` (fresh remote main; PR #663 merged).
Branch: `work/mfp-combo-child-options-worker1-20261005`.
Control: #660/comment5997722459 and the supplied Owner handoff. This bounded capability supersedes older source-only/WIP instructions for this work only. Final exact commit is recorded in the PR and #660 return; no merge, deployment or OTA is performed by this worker.

The Library handoff was read in full and reconstructed locally: 7,120 UTF-8 bytes, SHA256 `5ba2bc5c832173ac11a12b85fe0f6e14ad8040a2bc513a05022139d970e0313a`. This verifies the read reconstruction against reported byte length, not an independent raw download identity. Current comments, open PRs and remote branches showed no active Combo Child Options patch before edits. Ownership notices: #660/comment5997940615 and subsequent functional checkpoint.

## Result and retained authority

`comboSelections[].optionSelections` uses the existing `{optionSetId, optionIds}` shape. The Native formal selection resolver calls its same ordinary-product option implementation for each PRODUCT child. Configured defaults apply only to omitted sets; explicit empty selections remain overrides. Required/SINGLE/MULTI/min/max, membership and selected-option availability use the existing Admin optionCenter/productLinks facts. Each selected child option contributes its published adjustment once per child per combo unit. Combo quantity multiplies the resulting unit once; child standalone base/service amounts are excluded.

Child evidence is scoped by pool/group/band/choice/product/set/option. The same product and local group/choice IDs in different pools retain independent options. Frontend inputs use `mfpComboGroupKey(poolId,groupId)`; legacy groupId-only inputs remain compatible. Catalog/product/option projection interfaces are unchanged, so Worker 3's adapter can retain its separate file ownership.

The current quote producer already captures resolved selections and the current checkout factory already stores the frozen normalized intent. Neither writer changes. History producer/DTO now retains nested selections through list/detail serialization, and history UI displays those captured child identities/options without consulting the current menu. Legacy absent nested facts stay absent. No database/schema change, second engine, extra authority, polling or deployed setting/credential change.

## Functional evidence

- Pure native resolver vectors: 89 assertions pass across existing ordinary/plain cases plus default, explicit override/empty, required/no-default, SINGLE/MULTI min/max, child identity, service/quantity and captured selections.
- `FormalComboChildOrderRoomTest`: real synthetic Room quote -> canonical pricing validation -> existing checkout factory/coordinator payment/order commit -> remove option facts/change catalog price -> database close/reopen -> same order identity, money and child selections in both list and detail. Ordinary product options in the same order also survive. Payment amount remains 17,400 minor; combo unit 6,100 with qty2, ordinary unit5,200.
- `FormalCanonicalOrderReadProducerTest`: 12 tests pass, including immutable nested snapshot/JSON retention, malformed present data and legacy absent facts.
- Existing scoped Room quote/default/combo tests and native compilation pass.
- V3 MFP: 75 functional tests pass across ordering domain, combo child options/editor/history, workspace, checkout, selector and deep submission snapshot. Canonical money/options/combo transport case: 1 pass, 15 skipped. The final unique validation-message-key rendering fix reran the 9 combo/workspace tests, TypeScript check and Vite production build successfully.
- Actual Chrome clicks against a disposable synthetic fixture using the real ComboEditor: choose same product in main/addon, main soy and addon default oat, qty2 -> 12,200 minor; save/reopen preserves distinct choices. Explicit empty main selection saves as INCOMPLETE/checkoutReady=false and remains empty on reopen. This is local UI evidence, not a live deployed order.

Initial sandbox temp-directory/process denials were resolved by approved local execution; no source guards or operating-system/security settings were changed. One initial frontend RED was an inconsistent new test fixture (min2/max1); it was corrected to a valid max boundary fixture. The initial entire transport-file run included inherited public-browser guard cases; subsequent transport execution was narrowed to its single relevant history case.

## Review boundary and remaining gaps

Worker 2 independently reviews the exact candidate. Existing option quantities beyond unique quantity-one IDs remain outside this task. Live Admin -> MFP binding, non-WALK_IN channel support, deployment, actual Android process-kill/device reboot and physical printing are not certified by this bounded patch. No unresolved product decision was encountered. Parent owns integration and the single release operation.
