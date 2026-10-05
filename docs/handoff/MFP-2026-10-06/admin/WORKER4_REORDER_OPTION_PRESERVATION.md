> Historical stage report, prepared for repository handoff. Its SHA, local paths and publication statements describe that stage. See [the current index](README.md) for current remote references, integration warnings and superseding status.

# Worker4: Customer reorder grouped-option preservation

Result: local source repair complete; no push, PR creation, merge, deployment, workflow dispatch or live business write.

- Exact assigned and fetched parent: `ce790390d7683180792f88f77fad2bc96e28b2d1`, frozen Draft PR668. Fresh GitHub metadata confirmed that head and base branch `work/MFP-CUSTOMER-CONSUMER-WIRING-2026-10-05` at `b17d874ee0d4dafa6515c582594cae917ec38aa5`.
- New local commit: `c2ac2a82c911df7b3a4d604d600195d9efd75e29`, sole parent `ce790390d7683180792f88f77fad2bc96e28b2d1`.
- Isolated branch: `work/worker4-reorder-option-preservation`.
- Worktree: `./mfk-reorder-options`.
- Exactly three changed files, 74 additions / 6 deletions. Tracked worktree matches the committed HEAD. Generated dependencies/dist remain untracked and uncommitted.

## Functional bug and resulting behavior

Both existing Admin history projectors rebuilt a stored Customer reorder line and its combo children without copying `optionSelections`. A stored MAIN/SIZE:NORMAL and ADDON/SIZE:ALT therefore lost both child-specific choices and explicit OPTIONAL:[] clears, even though complete child tuples, captured labels and quantity survived. Top-level grouped choices and present-empty arrays were also lost. This was a read projection loss, not an admission or storage-writer change.

The existing `customerReorderIntentFromCart` pure contract copier now receives the projector's same existing normalized identities, labels, quantity, variation, flat selections and note, plus grouped option fields only when they were present in the stored facts. Its existing grouped-copy behavior retains each optionSetId/optionIds record, including empty sets. Complete pool/group/subPool/choice/product tuples remain independent, including the same product and local IDs in different pools or subpools. Legacy omitted fields remain omitted; no defaults or historical names are invented.

The same copier was already used by the legacy Customer intake to capture reorder facts. No contract, parser, catalog lookup, pricing calculator, order authority, admission path, writer or UI was added or changed. Current prices are not recomputed. Historical prices and historical order-line displays retain their separate captured facts.

## Exact committed scope

1. `v2admin/worker.ts`: one import of the existing copier; only `customerReorderIntentProjection` changes (function at line546).
2. `v3admin/worker.ts`: identical bounded import/projector changes (function at line559).
3. `v2admin/src/customer-reorder-option-projection.test.ts`: one new functional regression file importing and executing both actual Worker `mapCustomerOrderProjection` functions. No extracted stand-in or transport mock.

Each Worker diff is 6 added / 3 removed lines. The regression file has 62 lines. No Customer-public-snapshot producer hunk changed. `git diff --exit-code` against the parent confirmed `contracts`, `v3customer` and both `customer-runtime.ts` files unchanged. Image lane remains frozen at `14e3be81bc39c77b5520b49ed476fa852497d86e`; paused sellability worktree has no tracked changes.

## Verification evidence

Before production edits, all six new test cases failed for the expected missing grouped option fields. The preceding assertions for unchanged stored input and captured historical price facts passed. After the fix, the six new cases plus 28 existing ordinary Customer projection tests passed: **4 files, 34 tests, exit0**, Vitest4.1.10.

Command from `v2admin`:

```text
node node_modules/vitest/vitest.mjs run src/customer-reorder-option-projection.test.ts src/customer-ui8-history-projection.test.ts src/customer-ui7-pickup-projection.test.ts src/customer-ui6-projection.test.ts --pool=threads --maxWorkers=1 --no-file-parallelism
```

New checks cover standalone grouped MULTI choices, per-set empty choices, top-level empty arrays, independent child choices on full tuples, captured product/combo/choice/flat-option/variation labels, quantity/note, legacy omission versus present-empty, input preservation and unchanged separate historical price facts. Inputs include old published price fields; the returned reorder intent remains price-free. Responses are serialized through JSON like the API boundary.

Additional local checks passed: V2 Admin `npm run build`; V3 Admin `npm run typecheck` and `npm run build`; full V2/V3 Worker bundles using the already installed Rolldown dependency; `git diff --check`. Both UI builds emitted their existing >500kB chunk warnings. The first optional Worker bundle command found no esbuild executable; replacing that verification command with installed Rolldown succeeded without adding dependencies or changing source. No Wrangler/deployment command was invoked. V3 build identity was explicitly `LOCAL_UNCOMMITTED_REORDER_CHECK`; generated output is not a release artifact.

This is focused ordinary functional verification. No security-only tests/probes, live API calls, business submits/payments or physical runtime acceptance were run. No whole-system green or live Customer reorder acceptance is claimed.

## Review deliverables and remaining boundaries

- Verified incremental Git bundle: `./worker4-reorder-options.bundle`.
- Single-commit patch: `./worker4-reorder-patch/0001-fix-admin-preserve-grouped-options-in-customer-reord.patch`.

This increment depends on PR668's grouped contract copier at the exact assigned parent. Review/integration must retain that parent capability; applying only the Worker changes to an older contract is insufficient. Publication remains paused for parent base QA and external hosting-build coordination. Existing records that never captured option facts or labels cannot be recovered by this projector and are not reconstructed from today's catalog. The separate current MFP V3 availability binding gap and Owner sellability revision-policy decision remain unchanged.
