> Historical stage report, prepared for repository handoff. Its SHA, local paths and publication statements describe that stage. See [the current index](README.md) for current remote references, integration warnings and superseding status.

# Worker4 — minimal Admin CI packaging repair

Final reviewed branch SHA: `14e3be81bc39c77b5520b49ed476fa852497d86e`.
Draft PR: https://github.com/Pantonyeung/mfk/pull/666
Branch: `review/worker4-admin-product-media-20261005`.

This report supersedes the CI status in the earlier publication report. Product implementation `7a3abc13ba341e38e4c2da7a09ee9bf3d9800721` remains unchanged. The final head has that commit as its sole parent; the product baseline remains `f862f50699a462988ac79127275416145362266c`. PR target remains C50 integration head `fa9d8415ae59c34f09401f2e07142a141d18f3cc`, which adds only deployment-record documentation after f862.

## Exact defect and repair

Read all four failed Admin job logs. Every one reported that `/home/runner/work/mfk/mfk/v3admin/dist` did not exist. Existing `v2admin/wrangler.jsonc` already declares `assets.directory: ../v3admin/dist`; the affected jobs installed/tested/built only v2admin before the retained Wrangler dry-run.

Separate follow-up commit `14e3be81bc39c77b5520b49ed476fa852497d86e`, message `Build Admin V3 assets before Worker packaging checks`, adds one step to each affected Admin job: install existing V3 dependencies with the same existing npm flags, then `npm run build` from `v3admin` before its original dry-run.

Only four files changed, 20 added lines:

- `.github/workflows/admin-canonical-readback-r1.yml`
- `.github/workflows/admin-identity-canonical-r1.yml`
- `.github/workflows/customer-ui5-submit-wait-r1.yml`
- `.github/workflows/owner-runtime-connection-r2.yml`

No triggers, tests, assertions, deployment routes/configuration, bindings, authentication, guards, product files or projection hunks were changed. `git diff --exit-code 7a3abc13... HEAD -- v2admin v3admin contracts` passed. Worker5's Customer projection/defaults/child-option hunks remain untouched; later integration must preserve both workers' bounded hunks.

## Final-SHA local verification

- V2 focused media tests: 4 passed.
- V3 focused editor/media tests: 36 passed.
- V3 typecheck: passed.
- V2 build: passed.
- V3 build: passed; release.json contains exact `sourceSha=14e3be81bc39c77b5520b49ed476fa852497d86e`, build time `2026-10-05T17:05:28.817Z`, mode PRESERVATION. This is local packaging evidence, not an activated release.
- Wrangler 4.147.0 `deploy --dry-run --config wrangler.jsonc`: exited 0, read six V3 assets and compiled the existing Worker. Terminal ended with `--dry-run: exiting now`. No upload or authenticated Cloudflare metadata request was made by this local check.
- Follow-up bundle `worker4-admin-ci-packaging.bundle` verified successfully; requires parent commit `7a3abc13ba341e38e4c2da7a09ee9bf3d9800721`.
- Follow-up patch: `worker4-ci-packaging/0001-Build-Admin-V3-assets-before-Worker-packaging-checks.patch`.

Both local HEAD and the remote-tracking review ref resolve to the exact final SHA. Tracked working tree is clean. Only generated node_modules/dist directories are untracked and excluded from both commits.

## Exact CI result at final head

All four affected GitHub Actions workflows completed **SUCCESS**, with their Admin V3-assets build and original Wrangler dry-run passing:

| Workflow | Run | Result |
|---|---|---|
| admin-canonical-readback-r1 | https://github.com/Pantonyeung/mfk/actions/runs/37346060158 | SUCCESS |
| admin-identity-canonical-r1 | https://github.com/Pantonyeung/mfk/actions/runs/37346060278 | SUCCESS; Admin, owner, smm and v2local jobs passed |
| customer-ui5-submit-wait-r1 | https://github.com/Pantonyeung/mfk/actions/runs/37346060202 | SUCCESS; Admin, Customer, v2local and report jobs passed |
| owner-runtime-connection-r2 | https://github.com/Pantonyeung/mfk/actions/runs/37346060208 | SUCCESS; Admin and owner jobs passed |

All run records report `head_sha=14e3be81bc39c77b5520b49ed476fa852497d86e`. Draft PR readback is OPEN, MERGEABLE, two commits / 13 changed files / 346 additions and five deletions. Its overall merge-state check is **UNSTABLE**, not green, because of the separate external check below.

## Separate external hosting blocker — stopped

GitHub's check-runs API confirms an external `cloudflare-workers-and-pages` check on exact final head:

- Name: `Workers Builds: mfk-owner`
- Check-run ID: `111884961538`
- Status/conclusion: COMPLETED / FAILURE.
- Started and completed: `2026-10-05T17:07:52Z`.
- Provider Build ID: `f579c968-555f-435e-896c-af9fe286b4e1`.
- GitHub summary links it to the mfk-owner production build dashboard; summary provides no failure cause and zero annotations.

The pre-push repository workflow and ordinary webhook inspection did not cover this external hosting app. Consequently it did not establish the absence of all automatic hosting triggers. A failed automatic Owner build was reported after this review branch push; actual production runtime impact is unknown. No claim that production was unchanged or that all CI is green is made.

After discovering it, no further push, retry or dispatch was made. Only GitHub check records were read; the Cloudflare link was not followed and no Cloudflare metadata call or hosting/security change was attempted. The parent/release owner must handle this separate integration. No unrelated security/guard/portability repair was pursued.

The Draft PR description now records the final SHA, successful packaging repair and this external blocker. Formal PRODUCT_MEDIA binding, storage lifecycle, live upload/publish/readback and independent Keeta projection consumption remain unknown/unverified from the prior handoff. No merge, manual deployment or OTA was performed.
