# Pending Owner decision: no-APK MFP hosting

**DECISION PENDING / NOT IMPLEMENTED / NOT DEPLOYED.** Source basis: `57532e57997de6c3e00764b5a94fe98d7d6f8487`. These are two host placements of the same extracted Store Kernel, not two engines or proposals to run a second database beside today's authority.

Current canonical authority is Android Room StoreKernelDatabase, named morefun_store_kernel.db, with a single serial writer and transaction coordinator. The existing APK/LAN proxy does not satisfy a no-APK requirement. A transport-only UI change cannot remove the Android persistence binding.

| Option | Existing reuse | Smallest required host work | Tradeoff |
| --- | --- | --- | --- |
| A: store-computer non-APK service | Existing Java resolver/contracts, quote/checkout command semantics, canonical readback and receipt/inbox/outbox/journal/idempotency | Extract the same core from Android adapters; one portable persistence/transaction adapter and HTTP command/read adapter; one canonical DB/writer per store | Store operates a host; formal operation has less dependency on external connectivity but still needs the local host |
| B: centrally hosted instance of the same core, scoped per store | Same extracted core/contracts as A; no browser pricing/order authority | Same adapters plus store routing and approved published catalog reader; canonical state/writer resides centrally | No store-operated host; formal transactions depend on connectivity |

Neither is presently runnable. Java domain/contract reuse is concrete, but Room-bound quote/coordinator code needs persistence/host adaptation; it is not an unchanged portable server binary. Do not implement a JavaScript/cloud/browser pricing fork to avoid this extraction.

Preserve submission identities, receipts, frozen quotes/orders and canonical state across a separately planned transition. Each store has one effective authority/writer; do not leave two active stores/engines after moving it. Browser preview stays a preview. Offline browser drafts cannot become a parallel formal order/payment engine.

## Exact reuse points

All native paths below are under carrier/android/app/src/main/java/com/morefunos/smt/storekernel/ at the source SHA above:

- StoreKernelDatabase.java:30 database name, :36 serial writer, :57 Android Room construction.
- StoreKernelTransactionCoordinator.java:72 commit uses the same database transaction; snapshot/list and StoreKernelDao keep canonical state readback.
- business/FormalQuoteSelectionResolver.java and FormalCheckoutSourceContracts.java retain selection/price/quote contracts.
- business/FormalQuoteRoomProducer.java retains normalized quote/frozen intent semantics; it needs an adapted persistence boundary.
- business/FormalCheckoutCommitFactory.java:104 and FormalBusinessCommandBridgeController.java:75 retain CHECKOUT_PAYMENT_CONFIRM routing/commit semantics.
- business/FormalCanonicalOrderReadProducer.java reads captured snapshots without consulting today's menu.

Public read binding is separate, still unfinished: inject an approved store/admission-aware reader and invalidation caller into the existing PR667 composition seam. Do not embed credentials or change deployed settings in this handoff.

Friendly history child/option labels are also uncaptured. Host movement must preserve existing frozen values, not use today's menu to backfill/reprice old orders.

Owner selection is required before a separately bounded host extraction/transition plan. This archive selects neither option and performs no merge, deployment, OTA or authority migration.
