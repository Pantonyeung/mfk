> Historical stage report, prepared for repository handoff. Its SHA, local paths and publication statements describe that stage. See [the current index](README.md) for current remote references, integration warnings and superseding status.

# Worker4 — Admin formal data and real image upload

Phase: READ ONLY complete. No product code edited, no tests run, no push, merge, deploy, OTA, credential change or live business-data mutation.

## Exact admission evidence

- Repository: `Pantonyeung/mfk` only.
- Fresh remote main and isolated checkout HEAD: `4ebc70dcc1f1bb74647440e5658d364611fe2c2e`.
- PR #663: merged at `2026-10-05T15:12:28Z`, merge commit matches main.
- Isolated checkout: `./mfk`. `git status --porcelain` is empty. Existing parent workspaces were not accessed or reset.
- Fresh-read #660 and all comments, including Owner full-system correction and Work 01 instructions. Work 01 combo/pricing files were not changed.
- Read root AGENTS.md, Commander/Handoff, change control, controlling product crosswalk/A9R authority and relevant unified integration evidence. No nested Admin AGENTS.md or repository `.agents` directory is present. Historical Commander/Handoff branch pointers are older than the explicit Owner handoff/delegation; no implementation decision was based on those older pointers.
- Supplied handoff was fully read: 324 lines, no continuation. The reconstructed UTF-8 text was 7,120 bytes, matching its supplied size. Local reconstructed-text SHA-256: `5ba2bc5c832173ac11a12b85fe0f6e14ad8040a2bc513a05022139d970e0313a`; this is not a server raw-binary checksum.

## Live deployment mismatch — confirmed

Read-only public GETs returned HTTP 200:

| Target | Exact result |
|---|---|
| `https://admin.morefunos.com/api/health` | service `mfk-admin`, source `f862f50699a462988ac79127275416145362266c` |
| `https://admin.morefunos.com/release.json` | same source; release `v3admin-f862f50699a462988ac79127275416145362266c`; build `2026-10-05T01:45:02.191Z`; configurationWritesEnabled true; mode ACCEPTANCE |
| preview Pages `/release.json` | source `cfb43434c5a1e561f8e65193d7f25488d18d31fc`; build `2026-10-01T08:19:40.809Z` |

Fetched the deployed exact commit as an object for comparison; checkout HEAD remains main. The deployed commit's integration document and Wrangler config identify `v2admin/worker.ts` as the existing backend, `AdminSyncStore` as formal configuration/draft/publish authority, and `../v3admin/dist` as its assets. That source removed the duplicate V3 Worker/configs and preview media functions. Current main has those files again and a different release workflow/provider wiring.

Thus current-main source tests or a current-main build cannot be called proof of the live Admin. A release built directly from main also cannot be assumed to preserve the deployed Admin flow. Worker4 will not reconcile authentication or deployment topology independently.

Browser read-only check: live Admin loaded the matching client/server release and displayed its login form. No existing authenticated session was available. No PIN was entered. Actual formal snapshot, business counts, draft contents, upload/publish/reopen on production remain NOT VERIFIED.

## Existing formal data path — reuse

- V3 shell selects the formal ProductListPage and FormalProductEditor when formal draft mode is active; preview stores remain a separate branch.
- Current-main `v3admin/src/canonical.ts:15` reads `/api/admin-browser/active`.
- `v3admin/src/formal-draft.tsx:90`, `:123`, `:145` use the existing draft GET/PUT and draft/publish POST. The draft stores the existing snapshot and retains CAS identity/revision; publish uses the existing AdminSyncStore publisher.
- `v2admin/src/admin-config-save.ts:107` already preserves `snapshot.productMedia`.
- `v2admin/src/admin-product-operational-config.ts:41` defines existing fields: canonicalImageRef, r2ObjectKey, d1MediaRef, publicUrl, keetaImageUrl, storageState and lastVerifiedAt. Its D1 wording is an unimplemented historical contract, not authorization to create D1.
- Current-main `v3admin/src/product-list.tsx:139` consumes media.publicUrl / media.customerImageUrl / product.imageRef for the accepted thumbnail UI.
- Existing Customer projection in `v2admin/worker.ts:836` consumes media.publicUrl / media.canonicalImageRef / product.imageRef; the same behavior exists on the deployed source.
- Snapshot contracts and draft/publish retain these existing business fields. No second database or pricing/order path is needed to persist media metadata.

## Concrete upload gaps

1. **Formal editor is unbound.** `v3admin/src/formal-product-editor.tsx:73` saves basic product fields/options only. Its line 145 explicitly leaves images unconnected. This is also true in the deployed source.
2. **Current-main upload is preview only.** `product-media-api.ts:13` requires a preview flag, `:34` calls `/api/product-media`, and only the preview product editor invokes it. `v3admin/functions/api/product-media.js:33` has reusable content-addressed R2 object mechanics. Pages functions are not executed by the production Worker.
3. **Deployed upload is explicitly disabled.** At `f862f506...`, `product-media-api.ts` always returns false and throws `PRODUCT_MEDIA_NOT_BOUND_IN_C50_INTEGRATION`; preview media functions/configs do not exist.
4. **Formal service has no product-media endpoint/binding in source.** Deployed V2 Wrangler has only CUSTOMER_PAYMENT_EVIDENCE R2; current-main V3 release Wrangler likewise has no PRODUCT_MEDIA. A missing Worker route can fall through to SPA assets, so a successful HTML response is not upload success. No live POST was made.
5. **Distinct Keeta image is not consumed.** `v3admin/keeta-menu-projection.ts:151`, and deployed `v2admin/keeta-menu-projection.ts`, select product.imageRef for pictureList and ignore productMedia.keetaImageUrl. A separately uploaded Keeta image would not reach that existing projection without a bounded adapter change.

## Smallest repair proposal — paths for coordination, no edits yet

First coordinate the single released backend lineage and actual existing media bucket with the release owner. Recommendation: retain the currently deployed V2 backend / AdminSyncStore and V3 accepted UI, and apply a bounded media repair to that selected release source. Do not deploy both backend copies, replace auth, or merge the entire deployed lineage merely for this feature.

Proposed capability:

1. Add upload/read dispatch on the selected existing Admin Worker, reusing existing Admin admission and content-addressed R2 mechanics. Store bytes in a parent-approved existing media bucket and metadata in the current Admin draft snapshot; no D1, new DO or second authority.
2. Add the same Customer/Keeta media controls to FormalProductEditor using existing V3 styles. Upload returns a reference; Save commits that reference with basic/options changes in one current draft mutation. Cancel does not publish or overwrite canonical data. Preserve the current server-generated product identity and create-then-reopen workflow.
3. Preserve unknown product/media fields and existing option/default/print facts. Carry Customer imageRef/publicUrl and independent Keeta media URL in their existing fields, and show the saved Customer thumbnail after draft reread.
4. Coordinate the one-line media-source priority change in the selected Keeta projection with the Keeta worker if separate Keeta image delivery is in this implementation packet.

Proposed allowlist, subject to parent assignment:

- `v3admin/src/formal-product-editor.tsx`
- `v3admin/src/product-media-api.ts`
- new `v3admin/src/formal-product-media.ts` and a focused functional test
- new reusable `v3admin/src/product-media-field.tsx` (existing accepted UI classes/controls)
- `v3admin/src/formal-draft.tsx` only if needed to expose store-scoped upload through its existing provider, with no auth changes
- existing `v3admin/src/formal-product-editor.test.tsx` for the changed user journey
- selected `v2admin/worker.ts` and a focused media handler/test; alternatively `v3admin/worker.ts` only after parent selects that as the single released backend
- selected backend Wrangler config only for the reviewed media binding; release owner owns activation
- selected `v2admin/keeta-menu-projection.ts` and its existing test, coordinated with the Keeta worker

Avoid `formal-catalog.ts`, `formal-product-options.ts`, all combo/shared pricing/Store Kernel files, authentication files, guards, and unrelated routes. There is no need for an App/shell redesign or fixed polling.

Minimum functional checks after assignment:

- Upload real byte content to a fake local R2 binding, GET the returned media ref, assert exact bytes/content type and hash; upload failure never becomes a saved image.
- Save/reopen a formal media reference through the existing draft shape; thumbnail displays it; unrelated raw facts/options/defaults/prices/print settings survive. Cancel and failed Save do not replace canonical facts.
- If included, Keeta projection uses the independent configured image while its current no-independent-image behavior remains unchanged.
- Run the selected surface's typecheck/build after these bounded tests. No production write, guard/security suite, or deployment is part of those checks.

## Parent decisions / remaining gaps

- **Single release source:** A — retain current deployed V2 backend + V3 assets and reconcile only needed source; B — parent explicitly selects current-main V3 backend topology and owns preservation of accepted operational behavior. A is recommended because it matches verified live service source and the required V2 reuse. Worker4 changes no authentication in either option.
- **Media binding:** exact production product-media bucket/binding is not verified. The source-only preview bucket is `mfk-admin-v3-product-media-preview`; do not assume it exists or is the intended formal bucket. Parent can supply scoped target/bucket evidence and choose an existing bucket; Worker4 will not repurpose payment evidence or customer artwork storage silently.
- **Path ownership:** reserve media editor/client/helper and selected Worker route; coordinate Keeta adapter with the other worker. Wait for implementation assignment before edits.
- **Tests:** none run in this READ ONLY phase. Public identity reads and source comparison are evidence, not upload or deployment acceptance.
- Formal media binding metadata was not obtained. The release owner must verify the exact existing target/binding before activation.

Changed product files: **NONE**. Exact final checkout HEAD: `4ebc70dcc1f1bb74647440e5658d364611fe2c2e`.
