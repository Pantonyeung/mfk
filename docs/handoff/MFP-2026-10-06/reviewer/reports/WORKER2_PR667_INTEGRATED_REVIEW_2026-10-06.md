> Historical exact-source functional review, sanitized for repository handoff. Counts belong to the stated source SHA. Original local commands are historical; use ../RUNNING.md for portable commands. See ../README.md for the current combined verdict and remaining gaps.

# Worker 2 independent PR667 integrated review

Decision: **ACCEPT** for the injected published-catalog/current MFP ordering composition slice. No reproducible blocking functional bug found. This does not certify a deployed catalog caller or a formal Web transaction host.

Exact reviewed SHA: `57532e57997de6c3e00764b5a94fe98d7d6f8487`.
Exact base: `b2b8be7c23998838f64bba221508cc79a71959d0` (previously independently accepted combo candidate).
Original main: `4ebc70dcc1f1bb74647440e5658d364611fe2c2e`.
Fresh PR667 metadata and #660 comment 5999195215 match these identities and twelve declared integration paths. Review ran in detached `review-integrated`; final tracked checkout is unchanged. The reviewer-only browser harness was moved back to `review/integration` after execution.

## Independently executed checks

From `review-integrated/v3smt`:

```text
node node_modules/vitest/vitest.mjs run src/published-catalog-ordering-integration.test.tsx src/combo-child-options.test.tsx src/ordering-domain.test.ts src/ordering-workspace.test.tsx --pool=threads --maxWorkers=1 --no-file-parallelism
```

4 files / 27 tests passed. This includes the seven integration tests and overlapping required/default/min/max/explicit-empty child-option/editor/domain cases, ordinary product options, full child identity, quantity/service/edit retention, single addition of option price, conservative publication revalidation, source-specific cart comparison, published publish-time UI, initial unavailable/retry, LKG, coalesced lifecycle reads and listener cleanup.

```text
node node_modules/vitest/vitest.mjs run src/ordering-owner-closure.test.ts -t 'ORIGINAL|SORT|COMBINE|notes|service modes|service-mode|sequence preview|cartLineId' --pool=threads --maxWorkers=1 --no-file-parallelism
npm.cmd run typecheck
```

10 relevant existing cart/service/sequence cases passed / 21 skipped. Typecheck exit 0. No security-only suite run.

Independent mounted browser execution: `node review/integration/worker2-mounted-catalog.mjs` from task-2, using installed Chrome and a reviewer-only Vite harness on localhost:4318. **Two flows passed, no page errors.** External browser requests were blocked; no checkout authority, live provider, real order or payment was invoked.

* Pad: async startup reads the real existing Admin envelope + browser-readback producer, then the exact candidate mapper/binding/runtime/workspace. The same product in main/addon retains independent options. Configured Oat defaults are selected, main Soy override leaves addon Oat unchanged, explicit empty does not reapply Oat. Combo unit 6100 and quantity 2 total 12200 prove child bases/service are excluded and bands/choices/options added once. Holding the draft, publishing revision 8 and retrieving marks it `REVALIDATION_REQUIRED`; editing retains both child selections and quantity, then accepts the new 12400 amount. Ordinary default product options remain correct. Failed refresh retains products and both draft lines with visible LKG/error state and retry.
* Mobile: same async producer/mapper/runtime path renders the current Mobile surface; ordinary Oat default can be added to its cart summary at 9500.

The first harness run failed on the reviewer's ordinary-price expectation (9400). Source inspection confirmed the existing native `FormalQuoteSelectionResolver` adds a standard 100 surcharge in addition to configured 200 and option 200, giving 9000+100+200+200=9500. The corrected final harness passed; no product correction was needed.

Reproduce the mounted check by copying `review/integration/worker2-browser-entry.tsx` and `worker2-review.html` into the isolated candidate's v3smt directory, serving `node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 4318 --strictPort`, then running the script. The harness is explicitly local fixture code; it is not a product caller. Screenshots: `audit/worker2-pr667-mounted-pad.png`, `audit/worker2-pr667-mounted-mobile.png`, both independently viewed.

## Source evidence and unchanged accepted work

The three adapter Git blobs exactly match independently accepted `1d1fd2b2d6f789299cd096c799c5be89ef270026`:

| Path | Blob |
| --- | --- |
| v3smt/src/admin-catalog-adapter.ts | 4655cdeb263ab24bede563ca3857e79682386b43 |
| v3smt/src/admin-catalog-adapter.test.ts | 0052eaad6fd37f71de85d4052004a05a9b03dc6b |
| v3smt/src/catalog-read-binding.ts | 5f161ff039df8dee2ef565d805a15a43390aa015 |

No carrier/native files differ from the accepted combo base. The earlier Room/native result is carried as evidence for those identical files; it was not relabelled as a new native run. Original independent combo Java/Python artifact SHA256 values remain respectively `a48632055781f23a21746637678c69327d4fc0880ce939b61134b08fc6eda06b` and `cb3a597bd7a7f1eaf560d573f2709f345b78d2f9b16d0ba830d23ddfe63c9826`.

The new source union and `mfpOrderingSourceKey()` preserve published identity separately from real checkpoint identity. Current and held drafts reconcile on that identity; combined cart rows do not mix sources. Application props thread the injected reader to the ordering runtime. Startup, online, visible foreground and invalidation trigger coalesced reads; failure preserves memory LKG. No timer/polling, business write, second database/engine, invented checkpoint sequence or new admission settings were added. The current stylesheet is unchanged.

Twelve candidate paths relative to base: `.github/mfk-change-manifest.json`; `docs/handoff/MFP_COMBO_PUBLISHED_CATALOG_INTEGRATION_2026-10-05.md`; `v3smt/src/App.tsx`; the three adapter paths above; `v3smt/src/order-operations-runtime.tsx`; `v3smt/src/ordering-domain.ts`; `v3smt/src/ordering-owner-closure.ts`; `v3smt/src/ordering-runtime.tsx`; `v3smt/src/ordering-workspace.tsx`; `v3smt/src/published-catalog-ordering-integration.test.tsx`.

## Accepted bounds

Default startup still has no admitted published-catalog caller. Live read/doorbell admission and selected no-APK formal host remain unresolved. Memory LKG does not establish offline full-reload persistence. Operational stock/capacity, real order/payment/history end-to-end, device kill/reboot and printing were not tested. No deployment, merge, OTA, deployed credentials/settings change, or additional product gates were performed. Production build was not independently repeated; this review's independent evidence is the 37 focused tests, typecheck and two mounted fixture flows.

Customer PR665 was independently accepted separately at `b17d874ee0d4dafa6515c582594cae917ec38aa5`; see `WORKER2_CUSTOMER_PR665_REVIEW_2026-10-06.md` for its 9 functional + 3 production persistence + 2 browser checks and agreed contract/backend limits. The attempt to send that interim result through the app thread-message tool failed; the saved report and this final return provide the review outcome to the parent.
