# MFP implementation and functional handoff — 2026-10-06

**LOCAL TEST / NOT DEPLOYED. Hosting decision pending. Friendly child/option history labels are not captured.**

This documentation branch archives the bounded MFP implementation, technical inspection and independent Customer review. Product code stays in the existing source branches. It does not merge, deploy, activate OTA, alter credentials/settings or certify a complete public POS.

## Exact source

| Material | Exact SHA | Remote source |
| --- | --- | --- |
| Verified main / documentation base | `4ebc70dcc1f1bb74647440e5658d364611fe2c2e` | [main commit](https://github.com/Pantonyeung/mfk/commit/4ebc70dcc1f1bb74647440e5658d364611fe2c2e) |
| Combo Child Options | `b2b8be7c23998838f64bba221508cc79a71959d0` | [Draft PR664](https://github.com/Pantonyeung/mfk/pull/664) |
| Published catalog integration, dependent on Combo Child Options | `57532e57997de6c3e00764b5a94fe98d7d6f8487` | [Draft PR667](https://github.com/Pantonyeung/mfk/pull/667) |
| Independently reviewed Customer child-option UI | `7ced1bb050681119668e5e868dca168abbd34551` | Exact source reviewed; base `ce790390d7683180792f88f77fad2bc96e28b2d1` / PR668 |

PR664 and PR667 were freshly read before publishing this archive: both remain open Draft at the exact heads above. They are not changed by this documentation commit. The Customer review applies only to its stated SHA; later Customer code is maintained separately and is not duplicated here.

## Material inventory

- [Combo implementation and native/Room/frontend evidence](implementation/COMBO_CHILD_OPTIONS.md)
- [Published Admin catalog integration and injection boundary](implementation/COMBO_CATALOG_INTEGRATION.md)
- [Historical catalog compatibility inspection](reviews/COMBO_CATALOG_INSPECTION.md), superseded where noted by the integrated PR667 result
- [Independent Customer review](reviews/CUSTOMER_CHILD_OPTIONS_7ced1bb.md), with four local Chrome screenshots
- [MFP local fixture demonstration](demo/README.md), three unmodified JPEG screenshots and a self-contained offline HTML gallery
- [Pending no-APK hosting decision](HOSTING_DECISION.md), two placements of the same extracted Store Kernel and concrete reuse points
- [File sizes and SHA-256 inventory](INVENTORY.json)

There are 16 handoff files: seven Markdown documents, one offline HTML gallery, seven screenshots and one inventory. The inventory hashes the other 15 files. No raw tool logs, local machine paths, transfer helpers, session coordination messages, credentials or unrelated sources are included.

GitHub displays the HTML as source; download it and open locally for the gallery. This is an offline evidence artifact, not a hosted product preview. The stopped local demonstration was not restarted for this publication.

## Next bounded work

1. Review the exact existing product candidates before integration. Do not apply their source changes a second time.
2. Supply the approved store-scoped published Admin reader/admission and invalidation caller to PR667's existing injection point. Default main.tsx remains unbound.
3. Obtain the Owner's hosting decision before extracting or moving the single canonical Store Kernel authority. Neither option is implemented.
4. For history, a read-only rendering improvement can separate/number captured child rows and expose frozen IDs. Friendly names require an explicit later quote-time snapshot capture; never recover names from today's menu or reprice old orders.
5. Compare the exact-SHA Customer findings with the separately maintained final Customer source before creating follow-up patches.

Admin remains the published configuration authority. Formal price, quote, order and payment authority remains the single Store Kernel. Local browser totals are published-fact previews only. No second database/engine or fixed business polling is introduced.
