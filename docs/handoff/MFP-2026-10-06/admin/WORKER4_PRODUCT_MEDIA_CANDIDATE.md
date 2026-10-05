> Historical stage report, prepared for repository handoff. Its SHA, local paths and publication statements describe that stage. See [the current index](README.md) for current remote references, integration warnings and superseding status.

# Worker4 — bounded Admin product-media candidate

Status: implemented and verified locally; production binding and live acceptance BLOCKED. No deployment, push, merge, OTA, credentials/configuration change or live business-data mutation was performed.

## Exact source and delivery

- Repository: `Pantonyeung/mfk` only.
- Fresh main admission SHA: `4ebc70dcc1f1bb74647440e5658d364611fe2c2e`; PR663 confirmed merged. Main/#660 and applicable root instructions were read before implementation.
- Parent selected the verified live V2 backend + V3 assets family, rather than transplanting current-main's V3 backend.
- Exact implementation base and sole parent commit: `f862f50699a462988ac79127275416145362266c`.
- Candidate commit: `7a3abc13ba341e38e4c2da7a09ee9bf3d9800721`.
- Branch: `work/worker4-admin-product-media`.
- Isolated clone: `./mfk`.
- Patch: `0001-Add-Admin-product-image-upload-through-existing-draf.patch`.
- Incremental Git bundle: `worker4-product-media.bundle`; receiver requires the exact base commit above.
- The repository's tracked working tree/index is clean after this local commit. Generated, untracked `v2admin/node_modules`, `v3admin/node_modules` and `v3admin/dist` are outside the candidate; no package/lock/config changes were committed.

The Library handoff was fully read and locally verified as 7,120 UTF-8 bytes. Local reconstructed-text checksum: `5ba2bc5c832173ac11a12b85fe0f6e14ad8040a2bc513a05022139d970e0313a`; this is not a claimed server raw-binary checksum. See `WORKER4_ADMIN_READ_ONLY.md` for the initial 324-line handoff admission and deployment/source mismatch evidence.

## Resulting behavior

The existing V3 FormalProductEditor now has Customer and independent Keeta image upload fields using its existing media styles. Successful upload only updates the open form. Save writes references and any basic/options changes together through the existing formal draft mutation. Cancel/discard does not write those references. The existing draft/publish and AdminSyncStore remain the only configuration authority; prices, identity, options/defaults, print settings and unknown raw fields are preserved.

The selected V2 Worker now dispatches `POST /api/admin/product-media`. It obtains product identity from the same existing AdminSyncStore draft, falling back to active only when there is no draft, using the current admission/cookie readback route. It does not modify authentication. The handler stores actual file bytes through an injected R2-shaped media interface, hashes their content, and returns a content-addressed `/media/products?ref=...` URL. GET/HEAD return those stored bytes and metadata. New products still use the accepted create-then-reopen flow and existing server-generated identity.

Customer upload updates existing `product.imageRef`, `productMedia[productId].publicUrl`, `canonicalImageRef` and `r2ObjectKey`; an existing `customerImageUrl` is synchronized. Independent Keeta upload updates the existing `keetaImageUrl` field. Raw sibling media facts, extensions, historical D1/verification fields and unrelated products are retained; the candidate does not certify historical D1/verification claims or introduce D1.

Absent injected storage, the API returns 503 `PRODUCT_MEDIA_STORAGE_UNBOUND`, and the UI says the image service is not connected while retaining the previous image. Failed storage does not return upload success. No production bucket was invented, provisioned, repurposed or named in deployment configuration.

## Exact changed files

1. `v2admin/worker.ts` — bounded upload/read dispatch through the existing Admin store.
2. `v2admin/product-media.ts` — injected existing-style storage interface and actual byte upload/read handler.
3. `v2admin/src/product-media.test.ts` — four focused storage/Worker/draft/publish functional tests.
4. `v3admin/src/product-media-api.ts` — formal upload through the current cookie transport; preview remains disabled.
5. `v3admin/src/formal-product-media.ts` — atomic existing-schema reference updates, raw preservation and stale-media detection.
6. `v3admin/src/formal-product-media.test.ts` — three focused persistence/transport/thumbnail tests.
7. `v3admin/src/product-media-field.tsx` — existing-style upload fields and local success/error/busy state.
8. `v3admin/src/formal-product-editor.tsx` — one existing draft Save, image form state and existing navigation/discard behavior.
9. `v3admin/src/formal-product-editor.test.tsx` — three added upload/save/reopen, discard/busy and unbound-service journeys, plus existing editor regressions.

Diff: 326 insertions, 5 deletions. No auth, guards, Wrangler/config, combo/shared pricing, Store Kernel, Customer runtime or Keeta provider/projection edits.

## Functional verification

All are local checks against this bounded source candidate, not deployment acceptance.

| Check | Result / practical evidence |
|---|---|
| V2 `node node_modules/vitest/vitest.mjs run src/product-media.test.ts --pool=threads --maxWorkers=1 --no-file-parallelism` | 4 tests passed. Exact uploaded PNG bytes, hash and GET/HEAD readback; failed/unbound storage; existing draft product identity; same AdminSyncStore save/publish/reconstruct/active readback retains image and existing facts. |
| V3 scoped `formal-product-editor.test.tsx` + `formal-product-media.test.ts` | 36 tests passed: 33 editor tests and 3 helper/transport tests. Successful upload/save/reopen uses one existing draft PUT; busy disables save/close; discard/unbound upload creates no image-reference draft write; thumbnail and independent references survive; raw identity/pricing/options/defaults/extensions preserved. |
| V3 `node node_modules/typescript/bin/tsc --noEmit` | Passed after final source edits. |
| V3 `npm.cmd run build` | Passed after final source edits; 133 modules, existing bundle-size warning only. This was a local compile, not a release artifact: default local release metadata is not configured to this candidate SHA. Release owner must build with the coordinated release identity. |
| `git diff --cached --check` before commit | Passed. |

Storage fixtures are local byte-backed Maps; Store reconstruction uses local durable-storage-shaped Maps and a synthetic admitted Admin session to exercise existing configuration behavior. No live image or formal business write was made, and no security-only tests/probes were added.

## Blocked integration and parent decisions

1. **Formal media binding remains unknown.** At the selected `f862...` baseline, source-declared R2 is only `CUSTOMER_PAYMENT_EVIDENCE`. Candidate adds an optional `env.PRODUCT_MEDIA` injection seam using the historical media interface name, but does not bind it. Parent/release owner must verify the scoped actual existing media binding/bucket and its access policy before activation. Do not reuse the payment-evidence bucket silently. The removed preview implementation's bucket name is not production evidence.
2. **Live data/upload/publish acceptance remains unverified.** Public production health and release manifests reported `f862f50699a462988ac79127275416145362266c`, while main was `4ebc70d...` and preview was `cfb43434c5a1e561f8e65193d7f25488d18d31fc`. Browser showed a login form with no authenticated session. Actual formal snapshot, business counts and live upload→draft→publish→consumer readback require the coordinated release owner's admitted environment.
3. **Keeta consumption is a separate coordinated gap.** Its independent uploaded URL persists, but selected V2 Keeta projection still reads `product.imageRef` and ignores `productMedia.keetaImageUrl`. Keeta paths were explicitly excluded from Worker4's approved edit packet. Parent options: coordinate the existing projection's image priority with its assigned Keeta worker, or release Customer image functionality first and defer the independent Keeta control. Do not claim independent Keeta delivery is verified by this candidate.
4. **Single release owner integrates against the selected family.** This is a bounded local commit for parent integration, not a deployable/accepted production result. No independent deployment is authorized to Worker4.

Formal media binding metadata remains unverified. No further infrastructure access was attempted; the coordinated release owner owns that verification.
