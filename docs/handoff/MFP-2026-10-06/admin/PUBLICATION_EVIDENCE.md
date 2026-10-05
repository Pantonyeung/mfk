# Publication readback evidence

Observed 2026-10-05 22:36 UTC (2026-10-06 06:36 HKT), through GitHub metadata and local source/test checks only. Provider dashboards and Cloudflare metadata were not accessed. This is a curated evidence record, not a raw tool trace.

## Exact remote source

- [PR666](https://github.com/Pantonyeung/mfk/pull/666): OPEN / Draft, unchanged head `14e3be81bc39c77b5520b49ed476fa852497d86e`; base `fa9d8415ae59c34f09401f2e07142a141d18f3cc`. Remote ref readback independently matches the head.
- [PR668](https://github.com/Pantonyeung/mfk/pull/668): OPEN, head `ce790390d7683180792f88f77fad2bc96e28b2d1` when server publication was prepared.
- [PR669](https://github.com/Pantonyeung/mfk/pull/669): OPEN / Draft, exact head `c2ac2a82c911df7b3a4d604d600195d9efd75e29`, base `ce790390d7683180792f88f77fad2bc96e28b2d1`. Normal new-branch push preserved the original server commit; remote ref readback matches it.
- Fresh remote main remains `4ebc70dcc1f1bb74647440e5658d364611fe2c2e`; the docs-only handoff branch starts from that exact source.

## Server publication checks

GitHub-visible Actions jobs at exact server head reported success. Four workflow runs are preserved for review:

| Workflow | Run | Conclusion |
|---|---|---|
| admin-identity-canonical-r1 | [37382878066](https://github.com/Pantonyeung/mfk/actions/runs/37382878066) | SUCCESS |
| customer-ui5-submit-wait-r1 | [37382878153](https://github.com/Pantonyeung/mfk/actions/runs/37382878153) | SUCCESS |
| admin-canonical-readback-r1 | [37382878087](https://github.com/Pantonyeung/mfk/actions/runs/37382878087) | SUCCESS |
| owner-runtime-connection-r2 | [37382878040](https://github.com/Pantonyeung/mfk/actions/runs/37382878040) | SUCCESS |

The separate external `Workers Builds: mfk-owner` check [112008431324](https://github.com/Pantonyeung/mfk/runs/112008431324) reported COMPLETED / FAILURE at `2026-10-05T22:28:41Z`, against exact `c2ac2a82c911df7b3a4d604d600195d9efd75e29`. App slug: `cloudflare-workers-and-pages`. Its exposed output text is null and annotation count is zero. Its failure phase and production runtime impact remain UNKNOWN; no provider retry, repair or configuration change was attempted. Successful Actions checks do not override this external failure.

The prior image head's external check [111884961538](https://github.com/Pantonyeung/mfk/runs/111884961538) still reports FAILURE at exact `14e3be81bc39c77b5520b49ed476fa852497d86e`. The four successful image packaging workflows remain separately linked in the CI report.

## Portable reproduction and content scope

The handoff's repository-relative sellability test/config was executed against unchanged main source. Result: **one file, three characterization tests passed**, Vitest4.1.10, 2.79s, exit0. These reproduce the existing bug; no availability policy repair is present. Mocked cloud projection and synthetic local storage were used; no live transport was called.

The upload consists of seven scoped historical reports, the current index, this evidence record and the test/config pair, all below `docs/handoff/MFP-2026-10-06/admin/`. Existing media and server functional tests remain available at their pinned published source commits. Local user paths, private Library IDs, infrastructure dashboard IDs and assistant approval/message traces were removed from the report copies. Source checkout comparisons confirm no product files changed on the handoff branch. No credentials, real business snapshots, generated dependencies/dist, compiled bundles or raw tool traces are included.

Parent reports that Worker5's combined candidate already includes the server repair by cherry-pick: **do not apply it twice**. This handoff does not certify combined Customer regressions, live media binding, Keeta image consumption, current formal V3 availability or deployment acceptance.
