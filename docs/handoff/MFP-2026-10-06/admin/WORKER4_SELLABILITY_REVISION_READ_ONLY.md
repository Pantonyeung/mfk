> Historical stage report, prepared for repository handoff. Its SHA, local paths and publication statements describe that stage. See [the current index](README.md) for current remote references, integration warnings and superseding status.

# Worker4 — sellability revision investigation, read only

Audit base and fresh remote main: `4ebc70dcc1f1bb74647440e5658d364611fe2c2e`.
Isolated detached worktree: `./mfk-sellability-readonly`.
Its tracked tree is unchanged (`git diff --exit-code HEAD` passed); only declared package dependencies are untracked. No implementation, pricing/order authority, Customer projection, automatic rollover policy, database or deployed state was changed. No new commit/push/merge/deployment was performed. Image branch remains frozen at `14e3be81bc39c77b5520b49ed476fa852497d86e`.

## Report-name correction and exact defect

Whole-tree search at exact main found **no `setSellabilityOverride` symbol**. The matching real function is `localRuntime.setAvailability`.

- `v2local/src/runtime/local-runtime.ts:437`: interface declares `setAvailability(nodeId, status, expectedRevision)`.
- `:2646`: implementation takes only `(nodeId,status)` and ignores any third argument passed by callers.
- `:2627` and `:2650`: both read and successful write projections hardcode `revision:1`.
- `:2648`: writes from module-level cached `data`, replacing the whole existing local runtime envelope through `save()`.
- `:289` / `:329`: persisted state has `availability`, `availabilityBusinessDate` and a dining-only `diningRevision`; it has no availability revision. Neither reads nor writes advance one.

Consequences: callers cannot distinguish an old read from a newer availability state. Explicitly mismatched revisions are accepted; an older view can restore availability after a newer pause. Separately loaded runtime instances can also overwrite another product's more recent state because they save stale cached whole-envelope data.

## Minimal ordinary synthetic reproduction

The original probe ran outside the repository. Its portable handoff copy is now included here:

- `reproductions/sellability-revision.probe.test.ts`
- `reproductions/sellability-revision.probe.config.mjs`

Command, from isolated worktree `v2local`:

```text
node node_modules/vitest/vitest.mjs run --config ../docs/handoff/MFP-2026-10-06/admin/reproductions/sellability-revision.probe.config.mjs --pool=threads --maxWorkers=1 --no-file-parallelism
```

Result: **3 tests passed**, Vitest4.1.10, duration2.37s. These are characterization tests confirming the defect, not tests claiming a repair.

1. Read revision1 → set riceball paused with expected1 → stale original expected1 sets it available again. All three returned revisions are1; the stale available state is persisted.
2. Expected999 is accepted and persists soldout. A freshly read expected1 subsequently persists paused. Reload preserves paused, still returns revision1, has no persisted `availabilityRevision`, and retains diningRevision7.
3. Load two independent runtime module instances over the same synthetic storage. First pauses riceball. Second uses its older view to sell out tuna. Persisted riceball returns to available: the newer unrelated product update is lost.

The real runtime and Map-backed localStorage envelope were executed; cloud projection was mocked and no fetch occurred. Clock remained in one business day. No rollover/restore policy expectation was changed, no auth/security-only tests or native/device probes were run.

## Actual callers and current MFP reachability

**Reachable legacy paths at source:**

- `v2local/src/App.tsx:1082` chooses `localRuntime`; `:1156` mounts its `soldout` route with that runtime.
- `v2local/src/presentation/RuntimeSoldoutWorkspace.tsx:22` reads availability; `:57` passes the displayed `view.revision` as the third mutation argument. That argument is ignored by the implementation.
- `v2local/src/runtime/customer-cloud-intake.ts:429` processes existing Owner sellability commands; `:443` calls the same method with **two arguments**, not a revision. It handles SOLD_OUT/PAUSE/RESTORE commands through the existing legacy bridge. This caller must be accounted for before imposing a required revision at runtime.

**Not connected to the current default MFP V3 formal availability path:**

- `v3smt/src/App.tsx:32` passes `mfpOrderOperationsRuntimeBinding` to the current MFP application.
- `v3smt/src/order-operations-runtime.tsx:43` defines the unbound operations read; `:61` sets default `readOperations: unavailable`. The current formal Availability page therefore lacks its production operations read model.
- The V3 UI prepares SET_AVAILABILITY with the read model's expectedRevision (`order-operations-workspace.tsx:202`); `order-operations-domain.ts:470` converts it to `RUNTIME_AVAILABILITY_SET`; `:494`/`:501` preserve that revision in the formal command.
- `v3smt/src/formal-business-native-transport.ts:93` forwards expectedRevision to the native bridge; it does not import or call the legacy localRuntime.
- Native `FormalBusinessCommandContract.java:107` records `RUNTIME_AVAILABILITY_SET` as `MFP_ORDER_OPERATIONS_PRODUCTION_BINDING_MISSING`.
- `FormalBusinessCommandBridgeController.java:73` builds the blocked handler map and `:75` overrides only CHECKOUT_PAYMENT_CONFIRM. Thus the default native production construction does not install an availability writer.

Conclusion: the legacy revision bug is confirmed, but fixing it would **not** connect the current MFP V3 formal Availability feature. This is source reachability evidence at exact main; installed/live POS bundle and physical runtime behavior were not inspected or claimed.

## Existing persistence / authority that can be reused

- Legacy state key remains `mfk.v2local.runtime.v1`; no second store is necessary for a legacy counter repair.
- Its existing availability dictionary and business date already persist. `diningRevision` is dining-specific and must not be repurposed as availability's revision.
- `local-runtime.ts:846` / `:861` already demonstrate fresh durable-envelope read and durable-write-before-memory-success for dining. The availability repair can use the same pattern while keeping orders/holds/diningRevision raw and unchanged.
- Existing mutation serialization uses Web Locks when present and an in-process queue (`:877` onward). If legacy multi-instance correctness is in scope, availability writes/rollover need the same coordinated persisted read/compare/write pattern; adding a counter only to cached `data` would not fix the third reproduction.
- Native formal persistence already has StoreKernelAggregateEntity.revision and StoreKernelDao's expected-revision update. A future explicitly scoped formal availability implementation should use that single Store Kernel rather than adopting localStorage as a V3 authority or creating another DB.

## Smallest repair paths, pending parent assignment

For a **legacy-only** revision repair:

1. `v2local/src/runtime/local-runtime.ts`: persist an availability-specific counter in the existing envelope, load it compatibly from existing rows, return the actual counter, honor supplied expectedRevision, reject stale updates without state/outbox writes, and fresh-read/serialize the availability commit. Keep existing soldout→available business-day rollover and paused retention unchanged; state changes from rollover must participate in the same revision sequence.
2. New focused `v2local/src/runtime/availability-revision.test.ts`: ordinary current-update/stale-rejection/persistence-reload/raw-preservation/two-loaded-view outcomes. No security tests or broad refactor.
3. `v2local/src/runtime/customer-cloud-intake.ts` **only if** parent chooses to require revisions for every writer: its existing Owner sellability call needs an explicit current read and revision/conflict handling. Do not touch Customer public projection or Worker5-owned producer hunks.

No RuntimeSoldoutWorkspace edit is needed for the smallest repair: it already supplies the read revision and has existing mutation-error/manual-refresh behavior.

### Parent scope / contract decision

The counter itself is technical concurrency state and needs no new automatic-restore business policy. The unresolved caller contract should not be silently invented:

- **A, narrower compatibility repair:** enforce CAS when a revision is supplied (the existing UI path) while preserving the legacy two-argument Owner-command semantics; document that unconditional Owner command as such. This avoids changing command execution policy, but does not turn it into a revision-bound command.
- **B, all legacy writers use CAS:** make the Owner bridge read/pass current revision and define what happens if another writer wins before apply. Its conflict/reconcile semantics need parent selection; do not invent rejection, retry or auto-restore policy.

Separately, if the intended outcome is **current formal MFP availability**, parent should assign a distinct native read/handler/aggregate packet. Wiring that feature is larger than this legacy bug repair and cannot be achieved by fixing the V2 counter. No implementation has started for either option.
