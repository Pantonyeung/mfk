> Sanitized historical review snapshot. Findings and identities apply to the timestamps and source SHAs below.
> GitHub publication status and integration cautions are recorded in the handoff README.

# Worker3 Customer donor compatibility repair

Local commit: `b15644c922194c2f0284ad251d804ede71e8a763`.
Exact parent: `ce790390d7683180792f88f77fad2bc96e28b2d1` (PR668 candidate; its parent is `b17d874ee0d4dafa6515c582594cae917ec38aa5`).
Branch: `work/worker3-customer-donor-quote-reorder`.
Tracked worktree is clean. Commit object and exact parent were read back successfully.

The unchanged Worker2 executable reproduction first returned 6 PASS / 3 FAIL at the parent. After repair it returns 9 PASS / 0 FAIL: V2 restored-cart edit is 3440 rather than 3540; reorder is 3440 rather than 3580, preserves main A / addon B / explicit milk clears, and produces zero false price-change issues. These are donor compatibility failures in the PR668 candidate, not demonstrated live incidents.

## Changed files

- `v2customer/src/selection.ts`: reuse existing grouped builder semantics for once-only main option pricing; retain legacy addon-only flat pricing; explicit edited main options replace the saved main draft while addon groups stay intact; restore the same child draft from price-free reorder intent.
- `v2customer/src/reorder.ts`: restore full pool/group/subpool/choice/product identity and nested option groups through the existing helper, reprice against published facts, preserve ordinary grouped clears, and avoid reviving stale flat selections.
- `v2customer/src/App.tsx`: restore grouped main/ordinary options when editing, preserve grouped fields on save, and quote using the published main-pool identity.
- `v2customer/src/components/product-sheet-ui3.tsx`: preview that same edited main state and once-only price.
- `v2customer/test/customer-donor-options.test.mjs`: ten executable functional cases, including the actual JSX product-sheet subtotal.

No server projection, V3 editor, contract, schema, authority, pricing policy, dependency manifest or release configuration changed. W4 retains server projection ownership; W5 retains V3 editor ownership. The original Worker3 published-catalog adapter commit `1d1fd2b2d6f789299cd096c799c5be89ef270026` remains untouched in its separate checkout.

## Validation

| Check | Result |
| --- | --- |
| Unchanged Worker2 repro on exact parent | 6 PASS / 3 FAIL, expected failures reproduced |
| Same unchanged repro on repaired source | 9 PASS / 0 FAIL |
| `node --test --test-isolation=none --test-reporter=tap test/customer-donor-options.test.mjs` from v2customer | 10 PASS / 0 FAIL |
| V2 Customer TypeScript check and production build | PASS |
| V3 Customer TypeScript check and production build | PASS |
| Commit diff whitespace check | PASS |

The focused cases cover canonical grouped and legacy flat prices, editing main options while preserving addon choices, matching child product/local IDs in different pools, changed defaults, per-set clear versus whole-child empty groups, ordinary grouped reorder, stale flat display removal, unavailable options or changed product binding, genuine published price changes, immutable history/new cart identity, quantity/note, and actual V2 product-sheet totals.

The copied reviewer script is byte-identical to Task2's original: SHA256 `4ccae8e745c41fe99da0972e735a337bbc68933b148b559670fc2254c1768c36`. Its final JSON's SHA label is hardcoded to the PR668 baseline; repaired commit identity is the Git readback above. The reproduction read the isolated repaired checkout.


Builds used copies of already-local dependency directories with matching TypeScript 5.8.3 / React 19.2.8 / Vite 8.1.5 / React plugin 6.0.4; no dependency manifest or lockfile changes. The Node functional suite ran in its supported in-process isolation mode. V3 build warns that the hero background URL is resolved at runtime; this repair does not change that asset.

## Delivery and remaining work

Portable patch: `worker3-customer-donor-patch/0001-Preserve-grouped-Customer-options-in-donor-edits-and.patch`.

At source completion this was a local-only commit. The Owner subsequently authorized GitHub handoff publication. W5's final combined Customer candidate already contains this donor repair via cherry-pick: do not apply it again to that combined candidate. See the current central reviewer index for its exact integration SHA. No implementation blocker remains for this assigned slice; live product acceptance and physical printing are outside these fixture checks.
