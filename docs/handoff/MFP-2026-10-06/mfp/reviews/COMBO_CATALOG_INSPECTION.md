# Historical Combo/catalog compatibility inspection

Inspection inputs: Combo `b2b8be7c23998838f64bba221508cc79a71959d0`, adapter `1d1fd2b2d6f789299cd096c799c5be89ef270026`, main `4ebc70dcc1f1bb74647440e5658d364611fe2c2e`. This was a read-only inspection before integration. **Its implementation proposal is superseded by PR667 at `57532e57997de6c3e00764b5a94fe98d7d6f8487`; use the implementation handoff for the resulting behavior.**

## Compatible facts

The adapter maps published optionCenter sets, product links/defaults and full pool/group/band/choice/product identities into current ordering leaves. No second child-option representation or additional MfpOrderingComboChoice field is needed. A PRODUCT child's options come from the existing product lookup. Retain mfpComboGroupKey and mfpSelectedComboChoices; do not flatten child options or collapse products across pools.

Ordinary preview facts identify product/set/option; combo preview adds scoped child source identity. Native formal quote independently resolves COMBO-OPTION evidence. Browser preview fact IDs do not become authoritative normalized quote/order facts.

## Integration issues found and resolved in PR667

| Area | Inspection finding | Implemented disposition |
| --- | --- | --- |
| Domain provenance | Published Admin data lacks checkpoint appliedSeq/appliedAt/projectionHash | Truthful source union, no fabricated checkpoint fields |
| Workspace and held drafts | Direct projectionHash comparisons would miss/conflate Admin source identity | mfpOrderingSourceKey in reconciliation |
| Cart exactConfiguration | Same hard-coded projectionHash assumption | Same source-key helper |
| Runtime/UI composition | Standalone adapter was not supplied to active workspace | Optional catalog binding threaded through App/application/ordering runtime |
| Read lifecycle | Binding had single-flight/LKG but no startup or doorbell caller | One event-composed reader, optional invalidation and manual retry |
| Publication-wide material revisions | Global sourceRevision makes unrelated publication changes revalidate drafts | Conservative revalidation retained; no per-fact revision fabrication |

The inspected initial proposal included sync-runtime/main.tsx changes. The final integration did not change those files: lifecycle is composed inside ordering-runtime, and the default entry remains unbound. Do not implement the superseded file list again.

## Remaining read and host boundaries

The existing published reader targets the Admin active read seam; the source proves no approved MFP Web admission caller. A next caller needs admitted storeId, correct route/base, current admission header provider and a ready/changed lifecycle. This report contains no credential values and requests no settings/guard changes.

Use canonical publishedAt for freshness. Invalidation wakes a canonical read and never supplies business truth. Startup, visible foreground, reconnect and manual retry share the same binding; no interval. Store/admission changes must discard the previous context's binding. Read failures preserve in-session LKG. A full offline page reload has no persistent Admin envelope in this binding; do not cast one into checkpoint-typed Dexie rows.

The current formal checkout/receipt/history path remains native-backed. Published configuration consumption does not supply no-APK formal quote/payment/order transport, uncertainty/reload recovery or printing. The [hosting decision](../HOSTING_DECISION.md) remains pending.

## Review methodology retained

Compare combined mapper/domain/workspace on both surfaces; nested identities/defaults/explicit empty; ordinary options and quantity/service edits; active/held draft reconciliation; coalesced lifecycle and LKG failure; relevant cart/selector cases and typecheck/build. PR667 reports those actual results. This historical inspection did not execute them and makes no independent combined-runtime certification.
