# MFP Worker3 adapter and donor handoff — 2026-10-06

Repository scope: Pantonyeung/mfk. Owner authorized uploading all work to GitHub for other workers to take over at 06:23 HKT. This handoff branch contains documentation and sanitized evidence only, based on verified main `4ebc70dcc1f1bb74647440e5658d364611fe2c2e`.

## Exact frozen source branches

| Capability | GitHub branch | Exact source commit | Parent |
| --- | --- | --- | --- |
| Published Admin catalog adapter foundation | [work/worker3-web-mfp-published-catalog](https://github.com/Pantonyeung/mfk/tree/work/worker3-web-mfp-published-catalog) | [1d1fd2b2d6f789299cd096c799c5be89ef270026](https://github.com/Pantonyeung/mfk/commit/1d1fd2b2d6f789299cd096c799c5be89ef270026) | `4ebc70dcc1f1bb74647440e5658d364611fe2c2e` |
| Customer donor edit/reorder compatibility repair | [work/worker3-customer-donor-quote-reorder](https://github.com/Pantonyeung/mfk/tree/work/worker3-customer-donor-quote-reorder) | [b15644c922194c2f0284ad251d804ede71e8a763](https://github.com/Pantonyeung/mfk/commit/b15644c922194c2f0284ad251d804ede71e8a763) | `ce790390d7683180792f88f77fad2bc96e28b2d1` |

**Do not apply the donor repair twice. W5's final combined Customer candidate already contains these changes via cherry-pick.** Use the central Worker2 reviewer index to select the exact combined candidate, rather than stacking this source branch on top of it. The adapter is a frozen three-file foundation; it has no runtime consumer and must not be called a complete no-APK Web POS implementation.

## Findings and evidence

- [Web operating-path audit and adapter implementation](reports/worker3-web-mfp-readonly-audit.md): first missing catalog adapter; formal quote/commit/payment/history/recovery limits; 75 offline fixture tests and typecheck passed.
- [Customer donor repair](reports/worker3-customer-donor-repair.md): unchanged review repro moved from 6 pass/3 fail to 9 pass/0 fail; 10 additional executable cases passed, including actual V2 JSX price preview; V2/V3 Customer typechecks and builds passed.
- [Admin product-media independent review](reports/worker3-worker4-product-media-review.md): exact candidate `7a3abc13ba341e38e4c2da7a09ee9bf3d9800721`, 40 candidate + 4 independent tests passed; production media binding and Keeta consumption were not established.
- [Packaging follow-up review](reports/worker3-worker4-packaging-review-14e3be81.md): product bytes unchanged at `14e3be81bc39c77b5520b49ed476fa852497d86e`; four bounded build-before-dry-run workflow changes; historical external Owner build failure was not presented as product acceptance.
- [Public release/source inventory](reports/worker3-public-release-inventory.md): exact historical public identities, distinct SMT-wrapper and V3 POS targets, source-declared versus live-verified limits.
- [POS visual notes](reports/worker3-pos-ui-visual-notes.md): public empty-menu shell screenshot and concrete source review observations, without creating new release gates.

[Complete artifact inventory with SHA256 and byte counts](ARTIFACTS.json). [Sanitization scope](SANITIZATION.md).

Original diffs: [adapter patch](patches/0001-Add-published-Admin-catalog-adapter-for-MFP-Web-wiri.patch) and [donor repair patch](patches/0001-Preserve-grouped-Customer-options-in-donor-edits-and.patch).

[GitHub-visible source-push checks](evidence/github-source-push-checks.json) record completed failures for the existing `Workers Builds: mfk-owner` automation on both source SHAs. These were observed only; no rerun, metadata investigation or deployment-stage claim was made.

Source files in the adapter commit: `v3smt/src/admin-catalog-adapter.ts`, `v3smt/src/catalog-read-binding.ts`, `v3smt/src/admin-catalog-adapter.test.ts`.

Source files in the donor commit: `v2customer/src/App.tsx`, `v2customer/src/components/product-sheet-ui3.tsx`, `v2customer/src/reorder.ts`, `v2customer/src/selection.ts`, `v2customer/test/customer-donor-options.test.mjs`.

## Reproduce the archived functional evidence

The tests ran during the authorized implementation/review phase; no new product test run or live business action was performed for this upload.

For the donor branch, run `node --test --test-isolation=none --test-reporter=tap test/customer-donor-options.test.mjs` from `v2customer` with the declared dependencies. The unchanged Worker2 reproduction is archived byte-for-byte in `evidence/worker2-pr668-functional.mjs`; its original layout is `review/customer/worker2-pr668-functional.mjs` alongside `review-customer-options/` containing the selected source checkout. Its final SHA label is hardcoded to the parent even when repaired source is used.

For the independent media fixture, copy `evidence/worker3-product-media-flow.test.tsx` to `v3admin/review/worker3-product-media-flow.test.tsx` at the reviewed Admin candidate, then use the Vitest command recorded in its report. No fixture token or storage state represents a deployed credential or service.

The two patches preserve the original source diffs. Historical raw donor test/build output is archived under `evidence/functional/`. Successful V2 typecheck had empty stdout; its exit-0 result is recorded in the source-completion report rather than represented by a nonexistent raw log.

## Remaining integration work

Central review/integration refs remain the authority for selecting the next candidate. Native/browser formal-host integration, durable reload recovery, live configuration/order/payment acceptance, actual product-media storage, Keeta image consumption and physical printing remain outside the demonstrated fixture results. Existing historical source/status reports do not establish current deployment state.

No merge, deployment, OTA, force push, product edit, Cloudflare account lookup or live payment/order action is part of this publication. A branch push may trigger existing external build automation; any GitHub-visible status observation is informational and does not authorize a retry or infrastructure change.
