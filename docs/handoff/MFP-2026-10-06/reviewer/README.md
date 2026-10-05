# MFP central handoff index and independent functional review — 2026-10-06

WORK_ID: MFP-2026-10-06-INDEPENDENT-FUNCTIONAL-REVIEW

**接手起點：先讀本索引，再到下表對應 lane 的 README 與精確來源。各 lane 是不同基底的受測增量，並不是一個已接通或已部署的完整 release。請保留已驗收 commit／原失敗紀錄，先選來源，再依 RUNNING.md 重現相關功能；正式 host／admission／media 接入仍由同一 release owner 統籌。**

## All published work lanes

| Lane | Entry point / PR | Pinned handoff and source | Integration boundary |
|---|---|---|---|
| Central index + independent review | This README; [Draft PR672](https://github.com/Pantonyeung/mfk/pull/672); [full reviewer inventory](INVENTORY.md) | Fresh main 4ebc70dcc1f1bb74647440e5658d364611fe2c2e; exact reviewed products listed below | 59 reviewer files, preserved failed-to-fixed logs, portable tests and ten local screenshots. No product commits duplicated. |
| MFP combo / published runtime | [MFP README](https://github.com/Pantonyeung/mfk/blob/6dde1a0f1f4c85918e8dd07b7ec3bc74f59bb87b/docs/handoff/MFP-2026-10-06/mfp/README.md); PR664 / PR667 | Handoff 6dde1a0f1f4c85918e8dd07b7ec3bc74f59bb87b; product b2b8be7c / 57532e57 | 16 implementer artifacts; real host pending, local demo/screens not deployed, historical friendly labels not captured. |
| Adapter / client donor / other independent review | [Adapter/donor README](https://github.com/Pantonyeung/mfk/blob/ec04db3a20ab2a2cc282c540f2138fb41cc429b3/docs/handoff/MFP-2026-10-06/adapter-donor/README.md) | Handoff ec04db3a20ab2a2cc282c540f2138fb41cc429b3; source 1d1fd2b2 / b15644c9 | 35 implementer artifacts. Client donor is already inside final Customer source; do not apply it again. |
| Final Customer combined | [Customer README](https://github.com/Pantonyeung/mfk/blob/d7066c1d2a05d4e8102d463e13a1d3d26ab274ee/docs/handoff/MFP-2026-10-06/CUSTOMER_README_2026-10-06.md); [Draft PR670](https://github.com/Pantonyeung/mfk/pull/670) | Publication d7066c1d2a05d4e8102d463e13a1d3d26ab274ee; tested product b4ae57a86d187bd58427ef6d09e487464da316b5 | Base PR668; UI + client donor + server projection already integrated. Formal admission and Jar edit/reorder/labels pending. |
| Admin media / server repair / sellability findings | [Admin README](https://github.com/Pantonyeung/mfk/blob/566e09a4a1bf1a3f2aeaabe41b9c6ba38e6aaf88/docs/handoff/MFP-2026-10-06/admin/README.md); [Draft handoff PR671](https://github.com/Pantonyeung/mfk/pull/671) | Handoff 566e09a4a1bf1a3f2aeaabe41b9c6ba38e6aaf88; media PR666 14e3be81; server PR669 c2ac2a82 | 11 artifacts, seven reports. Media is the separate C50 family. Server repair is already in Customer b4ae57a8. Sellability characterization reproduces defects; no repair or Owner policy decision is claimed. |

This branch publishes reviewer evidence and test harnesses only. Every change is under docs/handoff/MFP-2026-10-06/reviewer/. Product commits are published separately by their implementers. This handoff does not merge, deploy, request OTA, dispatch workflows, change hosting or make a live order/payment.

Fresh main at handoff preparation: **4ebc70dcc1f1bb74647440e5658d364611fe2c2e** (PR663 merged). Root AGENTS, COMMANDER_CURRENT, HANDOFF_CURRENT, the controlling Owner crosswalk, change control and issue #660 were reread. Owner explicitly directed all work to GitHub at 2026-10-06 06:23 HKT. This authorizes this separate Draft PR while leaving the documented promotion boundaries intact.

## Current bounded decision

Combined Customer source **b4ae57a86d187bd58427ef6d09e487464da316b5** is **ACCEPT for the tested source functionality**:
34 executable Node cases, unchanged nine-case independent regression, three real Chrome cases, and separate V2/V3 typechecks passed. Counts are separate; author builds and other reviewers' results are not included.

The source base is **ce790390d7683180792f88f77fad2bc96e28b2d1**, whose overall affected donor regressions were REJECT (6 pass / 3 fail). Original logs and the nine-case reproducer remain byte-identical. See [failure-to-fix evidence](logs/README.md).

The browser chain uses actual Admin public projection source, child UI, saved cart, actual intent parser, both complete Worker history exports, actual donor reorder helper after changing defaults, and actual workspace writer/reload. Quantity 2 retains main NORMAL/addon ALT and optional clears, unit 5175 / total 10350 minor. Main SINGLE with max2 replaces its choice; MULTI keeps its existing limit. These are synthetic local flows, with zero HTTP POST. They are not formal host order acceptance.

## Exact source and PR index

| Work | PR | Exact reviewed SHA | Result and scope |
|---|---|---|---|
| Native/MFP combo child options | [664](https://github.com/Pantonyeung/mfk/pull/664) | b2b8be7c23998838f64bba221508cc79a71959d0 | ACCEPT: independent Java12, native89 assertions, V3 functional75, one filtered transport case, actual synthetic Room1 plus history12; typecheck. |
| Customer existing intake consumer | [665](https://github.com/Pantonyeung/mfk/pull/665) | b17d874ee0d4dafa6515c582594cae917ec38aa5 | ACCEPT for injected consumer: Node9, three independent persistence cases, Chrome2, typecheck. |
| Admin image packet | [666](https://github.com/Pantonyeung/mfk/pull/666) | 14e3be81bc39c77b5520b49ed476fa852497d86e; unchanged product source 7a3abc13ba341e38e4c2da7a09ee9bf3d9800721 | OTHER independent reviewer reported 44 passes. Worker2 did not rerun these tests. Four affected Actions succeeded; external mfk-owner build failed, cause/runtime impact unknown. Separate C50 source family. |
| Injected published catalog + MFP runtime | [667](https://github.com/Pantonyeung/mfk/pull/667) | 57532e57997de6c3e00764b5a94fe98d7d6f8487 | ACCEPT: functional27, ten filtered ordinary/cart cases, Chrome Pad/Mobile2, typecheck. Base is PR664 b2b8be7c. Adapter source 1d1fd2b2d6f789299cd096c799c5be89ef270026 had adapter22 plus independent8. |
| Customer defaults/grouped contract | [668](https://github.com/Pantonyeung/mfk/pull/668) | ce790390d7683180792f88f77fad2bc96e28b2d1 | Overall affected donor regression REJECT: independent 6 pass / 3 fail. V3-only creation/contract portion passed Node18, Chrome2 and typecheck. |
| Client donor repair | Combined packet, below | b15644c922194c2f0284ad251d804ede71e8a763 | ACCEPT client source: unchanged regression9, donor10 and V3 contract/connection18; V2/V3 typechecks. |
| Server history repair | [669](https://github.com/Pantonyeung/mfk/pull/669), original repair; also in PR670 | c2ac2a82c911df7b3a4d604d600195d9efd75e29 | ACCEPT server source: focused Vitest34 plus independent actual complete Worker projections2. Do not stack PR669 on top of final Customer. |
| Final Customer combined | [670](https://github.com/Pantonyeung/mfk/pull/670), Draft against PR668 | b4ae57a86d187bd58427ef6d09e487464da316b5; publication d7066c1d2a05d4e8102d463e13a1d3d26ab274ee | ACCEPT bounded source functionality: Node34, unchanged9, Chrome3, V2/V3 typechecks. Publication adds handoff evidence only; it is not deployed acceptance. |

Combined ancestry: UI 7ced1bb050681119668e5e868dca168abbd34551 → client integration 60012fa88c5783ea857962b7a764b903fb85e306 → server integration 9f39d794e3a57b6f58bec7daf8cb8b96ce5b6a8c → b4ae57a86d187bd58427ef6d09e487464da316b5. Five client and three server product blobs match their separately reviewed donors. This documentation branch does not duplicate those product commits.

Final Customer handoff: [README](https://github.com/Pantonyeung/mfk/blob/d7066c1d2a05d4e8102d463e13a1d3d26ab274ee/docs/handoff/MFP-2026-10-06/CUSTOMER_README_2026-10-06.md), [QA and rerun commands](https://github.com/Pantonyeung/mfk/blob/d7066c1d2a05d4e8102d463e13a1d3d26ab274ee/docs/handoff/MFP-2026-10-06/CUSTOMER_QA_2026-10-06.md), and [source/evidence manifest](https://github.com/Pantonyeung/mfk/blob/d7066c1d2a05d4e8102d463e13a1d3d26ab274ee/docs/handoff/MFP-2026-10-06/CUSTOMER_MANIFEST_2026-10-06.json). Fresh GitHub comparison confirms d7066c1d is one direct descendant commit of tested b4ae57a8, adding exactly 12 files under docs/handoff/MFP-2026-10-06/ and changing no product file. PR670 source workflows passed; external mfk-owner build failed. Formal admission and Jar entry/labels remain pending. **UI, client donor and server fixes are already integrated; do not cherry-pick any of them again.**

Additional implementer source handoff: [adapter/donor README at ec04db3a20ab2a2cc282c540f2138fb41cc429b3](https://github.com/Pantonyeung/mfk/blob/ec04db3a20ab2a2cc282c540f2138fb41cc429b3/docs/handoff/MFP-2026-10-06/adapter-donor/README.md), with [35-artifact inventory](https://github.com/Pantonyeung/mfk/blob/ec04db3a20ab2a2cc282c540f2138fb41cc429b3/docs/handoff/MFP-2026-10-06/adapter-donor/ARTIFACTS.json). Published source branches: [adapter](https://github.com/Pantonyeung/mfk/tree/work/worker3-web-mfp-published-catalog) at 1d1fd2b2d6f789299cd096c799c5be89ef270026 and [client donor](https://github.com/Pantonyeung/mfk/tree/work/worker3-customer-donor-quote-reorder) at b15644c922194c2f0284ad251d804ede71e8a763. The final combined Customer source already contains the donor; **do not apply it again**. These are separate implementer artifacts, not counted in this reviewer inventory. The implementer reported external owner build failures after those pushes and no manual deployment.

## Evidence and rerun entry points

Admin handoff [publication evidence](https://github.com/Pantonyeung/mfk/blob/566e09a4a1bf1a3f2aeaabe41b9c6ba38e6aaf88/docs/handoff/MFP-2026-10-06/admin/PUBLICATION_EVIDENCE.md) records the original unchanged [server repair PR669](https://github.com/Pantonyeung/mfk/pull/669) and separate [documentation PR671](https://github.com/Pantonyeung/mfk/pull/671). Fresh metadata matches c2ac2a82 and 566e09a4 respectively; both are Draft. The Admin README links its seven scoped reports and the repository-relative functional sellability characterization/config. That reproduction confirms defects, not a fix: the Owner revision policy remains undecided and default V3 availability bindings remain unconnected. No new sellability test or repair was performed by this reviewer for the central-index update.

MFP implementer handoff: [README at 6dde1a0f1f4c85918e8dd07b7ec3bc74f59bb87b](https://github.com/Pantonyeung/mfk/blob/6dde1a0f1f4c85918e8dd07b7ec3bc74f59bb87b/docs/handoff/MFP-2026-10-06/mfp/README.md), [16-artifact inventory](https://github.com/Pantonyeung/mfk/blob/6dde1a0f1f4c85918e8dd07b7ec3bc74f59bb87b/docs/handoff/MFP-2026-10-06/mfp/INVENTORY.json) and [hosting decision](https://github.com/Pantonyeung/mfk/blob/6dde1a0f1f4c85918e8dd07b7ec3bc74f59bb87b/docs/handoff/MFP-2026-10-06/mfp/HOSTING_DECISION.md). It preserves seven local screenshots, demo/reports and unchanged PR664/667 source identities. Its local HTML/screenshots are not deployed; formal host remains pending and historical friendly labels are not captured. These are separate implementer artifacts, not counted below.

- [Portable commands and requirements](RUNNING.md)
- [Minimal combo acceptance matrix](acceptance/WORKER2_COMBO_OPTIONS_ACCEPTANCE.md)
- [Final combined exact-source review](reports/WORKER2_COMBINED_CUSTOMER_REVIEW_2026-10-06.md)
- [Original PR668 failure review](reports/WORKER2_PR668_CUSTOMER_OPTIONS_REVIEW_2026-10-06.md)
- [Full artifact inventory and SHA256](INVENTORY.md)
- [Labelled local screenshots](screenshots/README.md)
- [06:00 owner progress prose](OWNER_PROGRESS_0600.txt)

Historical reports preserve their exact source decisions. Statements such as candidate pending/no push describe their original review time. README and the final combined report govern the latest bounded result. Local command paths were removed from published prose; portable test assertions preserve their original semantics.

## Remaining verification and successor boundaries

1. Public Customer provider and formal Store Kernel admission are unbound. No real host quote → formal commit → frozen order/history was exercised for the Customer combined packet. Native PR664's synthetic Room proof belongs to that exact source, not to a deployed Customer integration.
2. Jar has no line-edit/reorder entry and does not display nested child option names. The combined test proves actual helper → workspace reload boundaries, not a user pressing a Jar reorder button.
3. MFP needs approved real canonical read/invalidation admission. Default main entry is not made into a live reader. Operational stock/capacity, offline full-reload catalog persistence, actual device process kill/reboot and physical printing are not accepted by these local fixtures.
4. Admin PR666 has no proven production PRODUCT_MEDIA binding. Real storage upload/draft/publish/consumer acceptance and Keeta consumption of its independent image URL are unverified. Its separate source family requires integration review.
5. External mfk-owner build failures have no established root cause or production runtime impact. Observe the existing checks after this handoff push; do not retry, dispatch or change hosting to make them green.
6. No combined global CI/build/deployment acceptance is claimed. Parent retains the single release-owner role.

## Excluded local material

No product checkout copies/commits, bundles, credentials/environment files, private handoff, Library identity/transfer receipts/helpers, raw app results, assistant messages, dependency/cache/build trees, tool traces, Playwright traces, crash logs or unrelated demo-preview HTML are included. Functional logs are only synthetic assertions and captured business facts. Screenshots are renamed with LOCAL_FUNCTIONAL_TEST_NOT_DEPLOYED labels without changing pixels.

The inherited change manifest is intentionally unchanged: this documentation-only handoff stays within the explicitly requested subtree and adds no product or governance gate. Shadow governance evidence may therefore report the inherited manifest as historical rather than candidate-owned.
