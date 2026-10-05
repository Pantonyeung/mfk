# Reproduce the bounded functional review

Use two separate checkouts: this handoff branch and an isolated product source checkout. Node 24.16+ supports these TypeScript imports and registerHooks. Java17+ is required for pure native vectors; the original run used JBR21. Chrome is needed for browser cases.

Fetch the relevant implementer's branch/PR and check out the **full SHA listed in README**. Final Customer source is available through PR670, branch work/MFP-CUSTOMER-COMBINED-HANDOFF-2026-10-06: publication d7066c1d2a05d4e8102d463e13a1d3d26ab274ee retains tested product b4ae57a86d187bd58427ef6d09e487464da316b5 as its direct parent. Use the exact product SHA for the original acceptance rerun. Do not substitute a moving main or branch tip, and do not cherry-pick its already integrated UI/client/server repairs again.

Install only the locked dependencies needed in the source checkout, using the repository's normal npm ci --ignore-scripts --no-audit --no-fund. Harnesses import the source's existing dependencies; there is no second package or product engine.

## Source selection

From this handoff checkout, set the following PowerShell variables to your local paths:

    $review = Join-Path (Get-Location) 'docs/handoff/MFP-2026-10-06/reviewer'
    $env:MFP_REVIEW_SOURCE = '<absolute isolated product checkout>'
    $env:MFP_REVIEW_EXPECTED_SHA = '<full SHA from README>'
    $env:MFP_REVIEW_OUTPUT = '<absolute temporary evidence output directory>'

The selector verifies actual Git HEAD against the requested SHA. Portable derivatives change only imports/output paths and the final emitted SHA label. The independent assertions are unchanged. The original nine-case file is retained separately, SHA256 4ccae8e745c41fe99da0972e735a337bbc68933b148b559670fc2254c1768c36.

## Customer combined / PR668 original failures

    node "$review/tests/customer/pr668-functional.mjs"

Expected ce790390: 6 pass / 3 fail, exit1. Expected b15644c9 or b4ae57a8: 9 pass / 0 fail. Required/default/min/max, whole-child omission versus per-set clear, full child identity, once-only price, DTO freeze/workspace restore, historical copy, changed defaults and ordinary legacy regressions are covered. Both failure and fixed logs retain the original hardcoded ce790390 label; their filenames and logs/README declare the actual measured checkout SHA.

In b4ae57a8's v3customer directory:

    node --test --test-isolation=none test/customer-child-options.checks.mjs test/customer-option-contract.checks.mjs test/customer-connection.checks.mjs ../v2customer/test/customer-donor-options.test.mjs
    npm run typecheck

Run the V2 typecheck separately from v2customer:

    node node_modules/typescript/bin/tsc -b --pretty false

Expected: 34 executable Node cases, and two separate successful typechecks. No inherited security-only suites are part of these commands.

For the actual complete V2/V3 Worker frozen history projector:

    node "$review/tests/customer/server-reorder-functional.mjs"

Expected c2ac2a82 or b4ae57a8: two passes. To repeat the original server Vitest34, use the exact file list from the server review report in reports/. Do not fold these results into Node34.

For PR665's independent local persistence/controller boundary:

    node "$review/tests/customer/customer-persistence.mjs"

Expected b17d874e: three passes. Provider submission is a synthetic function, not an HTTP/live transaction.

## Three combined Chrome cases

With MFP_REVIEW_SOURCE=b4ae57a8 and its v3customer locked dependencies installed:

    node "$env:MFP_REVIEW_SOURCE/v3customer/node_modules/@playwright/test/cli.js" test --config "$review/tests/browser/playwright.config.mjs" --grep 'actual producer|main SINGLE' --reporter=line

Expected: three cases, mobile+desktop actual producer/helper journey and SINGLE/max2 regression. Default local port4325; override MFP_REVIEW_PORT if occupied. The config starts and stops source Vite. All external requests are aborted; HTTP POST must remain zero. Generated images/JSON and optional failure traces go to MFP_REVIEW_OUTPUT, not the preserved screenshot/log inventory. The helper outputs execute both full Worker modules. Jar edit/reorder buttons are absent and not claimed.

## Native combo baseline and PR664

The Python harness and Java file remain byte-identical to the original vectors:

    python "$review/tests/native/run_native_acceptance.py" "$env:MFP_REVIEW_SOURCE"

Expected baseline4ebc70dc: 2 pass / 10 fail. Expected b2b8be7c: 12 pass / 0 fail. The actual native resolver runs with an explicitly checked two-constant Admin stub; this is not Room.

From the exact source checkout:

    python .github/scripts/test_native_quote_selections.py

Expected b2b8be7c: 89 resolver assertions. Focused V3 test file lists and filtered transport command are in the exact candidate report.

Actual Room/history execution requires the existing Android SDK and Gradle toolchain. From carrier/android, use Gradle with:

    :app:testDebugUnitTest -x verifySmtWebBundle --tests '*FormalComboChildOrderRoomTest' --tests '*FormalCanonicalOrderReadProducerTest' --no-daemon --max-workers=1

Expected b2b8be7c: Room1 and pure history12. The preserved XML records the original successful synthetic execution; physical device/reboot/print remains unverified.

## Adapter / mounted MFP catalog

With source 1d1fd2b2 or integrated57532e57:

    node "$review/tests/adapter/adapter-functional.mjs"

Expected: eight independent producer/binding cases. Exact Vitest22 and integrated focused27/filter10 commands are in their reports.

The mounted fixture source and executable assertions are in tests/integration/. For the original layout, copy worker2-review.html and worker2-browser-entry.tsx as temporary **untracked** files into the isolated 57532e57 v3smt root, ensuring neither filename exists beforehand. Start that checkout's Vite on127.0.0.1:4318, then:

    node "$review/tests/integration/mounted-catalog.mjs"

Expected: Pad and Mobile two cases. The fixture uses actual envelope/browser readback and MfpOrderingRuntime with synthetic provider/security facts. No formal host quote/transaction is executed. Stop Vite afterward and remove only the two temporary fixture files you created. Never stage them as product changes. PNG output goes to MFP_REVIEW_OUTPUT.

## Publication checks

This handoff's tests are not deployed. Read source HEAD and tracked status after reruns, retain result counts separately, and report any failure at its actual SHA. Existing external hosting checks after push are observed only; no build retry or hosting action is authorized here.
