> Historical exact-source functional review, sanitized for repository handoff. Counts belong to the stated source SHA. Original local commands are historical; use ../RUNNING.md for portable commands. See ../README.md for the current combined verdict and remaining gaps.

# Worker 2 independent Customer PR665 review

Decision: **ACCEPT** for the bounded existing-contract Customer consumer wiring. No reproducible blocking functional defect found in the reviewed paths. This is source/local browser acceptance, not backend binding or live end-to-end acceptance.

Exact candidate: `b17d874ee0d4dafa6515c582594cae917ec38aa5`; base `4ebc70dcc1f1bb74647440e5658d364611fe2c2e`. PR665 metadata was read fresh and the detached `review-customer` checkout verified against that SHA. CI run 37344180749 was independently read: verification succeeded, deployment jobs skipped. Only the ten declared v3customer paths changed. No reviewer product changes.

Independent execution on that exact checkout:

* `node --test test/customer-connection.checks.mjs`: 9 passed. Covers published required option IDs/quantity/amount, configured combo IDs/once-only adjustment, missing required option/variation, duplicate flight, timeout/reload/original readback, NOT_CONNECTED identity retry, evidence invalidation, original receipt versus changed menu, unavailable readback without another POST.
* `npm.cmd run typecheck`: exit 0.
* Installed Chrome, `PLAYWRIGHT_CHANNEL=chrome`, `PLAYWRIGHT_PORT=4317`, `node node_modules/@playwright/test/cli.js test test/visual-home.spec.ts --grep 'published consumer|unbound consumer' --workers=1 --reporter=line`: 2 passed. Required choice -> quantity 2 -> draft HK$206.00 -> one UNKNOWN submission -> reload with provider unavailable -> recover -> query exactly the original submission ID -> canonical order/list/detail amount -> detail reload and return. Separate unavailable provider flow shows retry/error. The suite injects a fixture provider and blocks external requests; no real orders/payments were submitted.
* From task-2, `node --experimental-strip-types review/customer/worker2-customer-persistence.mjs`: 3 passed, using the actual V2 durable reader/writer, not the author's in-memory storage double. Pending/cart identity is persisted before the only mocked POST; UNKNOWN reload reads the original canonical amount (20600) without substituting draft amount (20400); delivered identity remains on another reload. PAY_AT_STORE NOT_CONNECTED reload retries the same submission/idempotency key. Last good catalog survives a failed refresh while ERROR blocks new submission.

The controller reuses V2 types, local draft arithmetic, selection validation and workspace persistence. The runtime wraps the existing provider/injection; it does not adopt the legacy cloud quote as a new authority. App startup/focus/online trigger reads; no new fixed business polling was added. Canonical order screens use provider projections and submitted results rather than fabricating a local order/history row. P07 readiness policy and v2 provider remain unchanged.

Limits accepted by the task: published option defaults and combo child option configuration are absent from the existing Customer contract; this PR does not extend them. Live backend binding remains unavailable. Other preview screens and real order/payment/physical-device behavior are not certified. Only the two relevant browser flows were independently rerun, not the author's full 14-check visual set or build. The canonical amount remains a provider readback/projection fact rather than a new persisted local order authority; the existing durable pending intent retains canonical identity.

Evidence: `review/customer/worker2-customer-persistence.mjs`, `audit/customer-consumer-readback.png`, `audit/customer-consumer-unavailable.png`. Reviewer-generated dependencies/results remain local. Original combo acceptance Java/Python artifacts were preserved.
