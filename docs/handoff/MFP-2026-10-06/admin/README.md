# Admin handoff, 2026-10-06

Owner requested GitHub publication so other workers can take over. This directory records Worker4's bounded Admin media, CI packaging, server reorder and read-only sellability work. Product source remains frozen. This handoff issues normal Git publication only, with no merge, manual deployment, OTA or live business-write command. The external hosting app's failure phase and production impact remain unknown.

## Exact source references

| Work | Preserved source | Review and dependency |
|---|---|---|
| Admin media + CI packaging | [`14e3be81bc39c77b5520b49ed476fa852497d86e`](https://github.com/Pantonyeung/mfk/commit/14e3be81bc39c77b5520b49ed476fa852497d86e) | [Draft PR666](https://github.com/Pantonyeung/mfk/pull/666), `review/worker4-admin-product-media-20261005`; remote SHA freshly verified unchanged. |
| Original media implementation | [`7a3abc13ba341e38e4c2da7a09ee9bf3d9800721`](https://github.com/Pantonyeung/mfk/commit/7a3abc13ba341e38e4c2da7a09ee9bf3d9800721) | Sole parent `f862f50699a462988ac79127275416145362266c`, the observed deployed V2 backend/V3 assets family. Packaging follow-up changes only four workflow files. |
| Server reorder grouped-option repair | [`c2ac2a82c911df7b3a4d604d600195d9efd75e29`](https://github.com/Pantonyeung/mfk/commit/c2ac2a82c911df7b3a4d604d600195d9efd75e29) | [Draft PR669](https://github.com/Pantonyeung/mfk/pull/669), `review/worker4-admin-reorder-options-20261006`; sole parent `ce790390d7683180792f88f77fad2bc96e28b2d1` ([PR668](https://github.com/Pantonyeung/mfk/pull/668)). Requires that grouped contract copier. |
| Sellability read-only reproduction and docs comparison base | [`4ebc70dcc1f1bb74647440e5658d364611fe2c2e`](https://github.com/Pantonyeung/mfk/commit/4ebc70dcc1f1bb74647440e5658d364611fe2c2e) | Fresh main readback remains this SHA. This handoff branch adds files only below `docs/handoff/MFP-2026-10-06/admin/`. |

**Do not apply the server reorder repair twice.** Parent reports that Worker5's combined candidate already includes it by cherry-pick. Use the central handoff index for that combined candidate's final SHA; compare the existing projector hunks before integration. PR669 preserves the original exact server commit for review and handoff.

Media and reorder sources have different exact parents. They are bounded increments, not a combined accepted release. The single release owner must preserve the selected deployed backend/configuration authority when integrating them.

## Upload inventory

Seven reports are preserved below with historical-stage labels. Statements such as “no push” or earlier CI failures refer to the stage described; the current remote references above and packaging report supersede them.

| Report | Contents |
|---|---|
| [Initial Admin audit](WORKER4_ADMIN_READ_ONLY.md) | Exact source/live mismatch, existing formal draft/media paths, initial functional repair scope and missing binding evidence. |
| [Media implementation](WORKER4_PRODUCT_MEDIA_CANDIDATE.md) | Nine-file source scope, actual byte storage seam, same-draft persistence, 40 focused checks and remaining live/Keeta/storage gaps. |
| [Initial review publication](WORKER4_REVIEW_PUBLICATION.md) | Original nine-file PR publication and initial packaging failures; later reports supersede its old head/check status. |
| [CI packaging repair](WORKER4_CI_PACKAGING_FIX.md) | Four workflow-only changes, exact final SHA and four successful Actions runs. |
| [External Owner check](WORKER4_OWNER_EXTERNAL_CHECK_READ_ONLY.md) | GitHub-visible failed hosting check, source-declared Owner target, and unknown failure phase/production impact. |
| [Server reorder repair](WORKER4_REORDER_OPTION_PRESERVATION.md) | Three-file repair, grouped field/empty-set/full-tuple preservation, legacy compatibility and 34 focused functional checks. |
| [Sellability read-only investigation](WORKER4_SELLABILITY_REVISION_READ_ONLY.md) | Actual API/callers, three defect reproductions, existing persistence reuse, current V3 binding gap and pending Owner policy options. |

Existing committed functional tests are accessible at pinned source SHAs:

- [Media byte/draft/publish tests](https://github.com/Pantonyeung/mfk/blob/14e3be81bc39c77b5520b49ed476fa852497d86e/v2admin/src/product-media.test.ts).
- [Formal media preservation/transport tests](https://github.com/Pantonyeung/mfk/blob/14e3be81bc39c77b5520b49ed476fa852497d86e/v3admin/src/formal-product-media.test.ts) and [editor upload/save/discard journeys](https://github.com/Pantonyeung/mfk/blob/14e3be81bc39c77b5520b49ed476fa852497d86e/v3admin/src/formal-product-editor.test.tsx).
- [Both actual server reorder projectors regression](https://github.com/Pantonyeung/mfk/blob/c2ac2a82c911df7b3a4d604d600195d9efd75e29/v2admin/src/customer-reorder-option-projection.test.ts).
- Newly uploaded [sellability characterization test](reproductions/sellability-revision.probe.test.ts) and [repository-relative config](reproductions/sellability-revision.probe.config.mjs).

The portable copy was verified on the unchanged main source: one file, three characterization tests passed, Vitest4.1.10, 2.79s. Fresh remote and check evidence is recorded in [publication evidence](PUBLICATION_EVIDENCE.md).

## Sellability reproduction

From this handoff checkout's `v2local` directory, install only its declared dependencies and run:

```text
npm install --no-audit --no-fund --legacy-peer-deps --package-lock=false
node node_modules/vitest/vitest.mjs run --config ../docs/handoff/MFP-2026-10-06/admin/reproductions/sellability-revision.probe.config.mjs --pool=threads --maxWorkers=1 --no-file-parallelism
```

Three passing characterization cases reproduce the existing defect: a stale revision overwrites a newer pause, revision999 is accepted, and a second loaded runtime instance loses another product's newer state. They execute the actual runtime against synthetic storage with cloud projection mocked; no live transport is called. **PASS here confirms the defect, not a repair.** No sellability policy or product source was changed. The portable copy removes the original machine-specific import/config paths.

## Remaining gaps

- Formal `PRODUCT_MEDIA` production binding and storage lifecycle are unverified. Live upload/draft/publish/consumer acceptance is pending. The formal image controls are candidate wiring within existing V3 styles; synthetic tests do not establish production UI acceptance. Upload cancellation discards the reference, not an already-stored object. Independent `keetaImageUrl` persists but its existing Keeta projection does not consume it.
- Four image packaging Actions succeeded, while the separate [external `Workers Builds: mfk-owner` check](https://github.com/Pantonyeung/mfk/runs/111884961538) failed. GitHub reveals no failure phase or production runtime impact. Only GitHub-visible check evidence is inspected; no Cloudflare metadata or retry is performed. Publication can trigger that external hosting app; check results do not establish deployment acceptance.
- Server reorder repair retains existing stored facts; it cannot reconstruct option facts or labels that were never captured. Combined client reorder/price and child-UI review belongs to the coordinated Customer lane.
- Owner has not selected the legacy revision policy: option1 honors supplied revisions and preserves the legacy Owner writer; option2 requires revisions from every writer and needs Owner bridge/conflict handling changes. **No repair is implemented.** Current default MFP V3 availability read/write bindings remain unconnected in source; a V2 revision repair would not deliver formal MFP sellability.

Reports contain scoped source facts and synthetic test evidence. Local user paths, private Library identifiers, private infrastructure dashboard identifiers and assistant approval/message traces were removed from the handoff copies. No actual configuration snapshot, credential or raw tool trace is included.
