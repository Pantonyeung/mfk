# MFK Identity Session R1｜Browser Acceptance Pack

Status: `SOURCE_PREPARED / PHYSICAL_NOT_RUN`

Execution result: `NOT_RUN`

Store: `MF01` only

Scope: Admin Web, Owner donor read-only Web, MFP Mobile Web, Customer Guest

Out of scope: deploy, production cutover, OTA, Customer member auth, Keeta auth/token lifecycle

This pack is a manual acceptance script. Its presence is not browser evidence and does not mean any row passed. Before a run, record the exact deployed source SHA, build ID, Worker version, URL, browser/device version, tester, and timestamp. A source-only build may be reported only as `SOURCE_VERIFIED`; browser rows remain `NOT_RUN` until exercised against that exact deployment.

## 1. Preconditions and evidence header

- Acceptance deployment has a readable exact source SHA and build ID matching the candidate under test.
- HTTPS is valid. Admin and MFP Mobile identity routes reach the canonical `AdminSyncStore` session authority.
- A current `MF01` Admin account and MFP operator account exist. Use dedicated acceptance credentials; never paste credentials into this document, screenshots, URL, console, or issue text.
- Test with normal browsing first, then Private Browsing only for the explicit clean-device check.
- Keep Network and Console recording enabled, with request/response bodies containing login proof excluded from screenshots and exports.
- Do not change or test Keeta connection, OAuth, provider token, token auto-refresh, payload, webhook, or provider mutation in this pack.

Evidence header to complete per run:

| Field | Value |
|---|---|
| Exact source SHA | `NOT_RUN` |
| Build ID / Worker version | `NOT_RUN` |
| Admin URL | `NOT_RUN` |
| MFP Mobile URL | `NOT_RUN` |
| Customer URL | `NOT_RUN` |
| Browser / OS / device | `NOT_RUN` |
| Started / finished at | `NOT_RUN` |
| Tester | `NOT_RUN` |

## 2. Credential inspection rule

At each marked inspection point, verify all of the following:

- `localStorage`, `sessionStorage`, IndexedDB, Cache Storage, URL/query/history, and Console contain no Session ID, remembered-device credential, password, PIN, login proof, cookie value, or custom session header.
- A non-secret device ID is allowed. Customer cart, submission references, UI preferences, and other explicitly non-authoritative business drafts are not identity credentials.
- `__Host-mfk_session` and `__Host-mfk_remember` may appear in the browser cookie panel only with `Secure`, `HttpOnly`, `SameSite=Lax`, and `Path=/`; JavaScript must not be able to read their values.
- Login proof may be sent once in the HTTPS POST body. It must not reappear in storage, URL, Console, a GET request, or a later business request.
- The preview/deployment acceptance token is not staff identity and must never satisfy an Admin or MFP business-session check.

Any forbidden credential observation is `FAILED`, requires immediate evidence redaction, session/credential revocation, and security review. Do not continue with business acceptance.

## 3. Required lifecycle script

Run the complete sequence on Admin, then repeat on MFP Mobile unless a step says otherwise.

### LOGIN

1. Start from a browser profile with no MFK cookies or storage.
2. Open the surface and confirm protected content is unavailable before canonical session readback.
3. Enter login ID and PIN, enable remember-device, and submit once.
4. Confirm the UI enters only after `/auth/session` canonical readback succeeds.
5. Perform the credential inspection rule. Confirm the URL contains no identity credential.

### RELOAD

1. Reload normally, then perform a hard reload.
2. Confirm the UI waits for canonical cookie-session readback and restores the same safe Session View.
3. Simulate a readback network failure. Confirm the state is unknown/locked rather than using stale browser identity.
4. Restore network, read back again, and perform the credential inspection rule.

### SECOND_TAB

1. While the first tab is authenticated, open the same URL in a second tab.
2. Confirm the second tab establishes UI identity through its own canonical readback; it must not depend on a token copied through storage or URL.
3. Sign out in one tab. Refresh or trigger a protected readback in the other tab and confirm it returns to Login.
4. Perform the credential inspection rule in both tabs.

### BACKGROUND_FOREGROUND

1. Authenticate, then background the browser/app for at least two minutes and lock/unlock the device once.
2. Return to the foreground. Confirm canonical readback is used before a protected mutation.
3. Repeat across the 24-hour session boundary with an accelerated acceptance clock or a dedicated short-lived acceptance fixture. At expiry the surface must fail closed.
4. Perform the credential inspection rule.

### LOGOUT

1. Authenticate with remember-device enabled.
2. Choose ordinary logout, not forget-device.
3. Confirm canonical readback returns unauthenticated and protected content disappears in all tabs.
4. Confirm the remembered-device availability screen may still show safe actor/device labels but never a credential value.

### CONTINUE

1. From the post-logout remembered-device screen, press Continue once.
2. Confirm a new 24-hour Session is issued only after remembered-device exchange and canonical readback.
3. Replay the pre-Continue remembered credential using the controlled server test fixture; it must return 401. Never expose the credential value in browser evidence.
4. Repeat credential inspection. No PIN/password prompt is expected on the remembered device.

### FORGET_DEVICE

1. Choose “logout and forget this device”.
2. Confirm both active Session and remembered-device record are revoked by canonical readback.
3. Reload and open a second tab. Continue must no longer be offered; normal login is required.
4. Clear browser data and confirm the result remains normal login, with no recovered local identity.

Owner donor note: its retained rollback surface exercises `LOGIN`, `RELOAD`, `SECOND_TAB`, `BACKGROUND_FOREGROUND`, and `LOGOUT` as read-only cookie transport. It does not establish a separate remember/Continue authority. Admin Mobile is the target Owner surface.

## 4. Browser matrix

Every row starts as `NOT_RUN`. Use only `PASS`, `FAILED`, `BLOCKED`, or `NOT_RUN` in this table and attach evidence to the exact deployment identity.

| Browser | Surface | LOGIN | CONTINUE | RELOAD | SECOND_TAB | BACKGROUND_FOREGROUND | LOGOUT | FORGET_DEVICE | Credential inspection | Result |
|---|---|---|---|---|---|---|---|---|---|---|
| Safari (macOS) | Admin | NOT_RUN | NOT_RUN | NOT_RUN | NOT_RUN | NOT_RUN | NOT_RUN | NOT_RUN | NOT_RUN | NOT_RUN |
| Safari (macOS) | MFP Mobile | NOT_RUN | NOT_RUN | NOT_RUN | NOT_RUN | NOT_RUN | NOT_RUN | NOT_RUN | NOT_RUN | NOT_RUN |
| iPhone Safari | Admin | NOT_RUN | NOT_RUN | NOT_RUN | NOT_RUN | NOT_RUN | NOT_RUN | NOT_RUN | NOT_RUN | NOT_RUN |
| iPhone Safari | MFP Mobile | NOT_RUN | NOT_RUN | NOT_RUN | NOT_RUN | NOT_RUN | NOT_RUN | NOT_RUN | NOT_RUN | NOT_RUN |
| Chrome | Admin | NOT_RUN | NOT_RUN | NOT_RUN | NOT_RUN | NOT_RUN | NOT_RUN | NOT_RUN | NOT_RUN | NOT_RUN |
| Chrome | MFP Mobile | NOT_RUN | NOT_RUN | NOT_RUN | NOT_RUN | NOT_RUN | NOT_RUN | NOT_RUN | NOT_RUN | NOT_RUN |

Safari-specific checks:

- Close every window, reopen from the home-screen icon/bookmark, and confirm a fresh canonical readback occurs before identity or protected data is shown.
- After deploying a newer build in a future authorized run, confirm the service worker/browser cache cannot show authenticated UI based on an older JavaScript bundle without successful current session readback.
- With Private Browsing, confirm remember-device does not survive the private profile and no stale identity is imported from the normal profile.

## 5. Customer closure

### CUSTOMER_MEMBER_NOT_WIRED

1. Open the Customer member/account screen in each browser.
2. Confirm membership activation, login, temporary-password change, and automated recovery actions remain disabled or explicitly unavailable.
3. Typing a phone/password into presentation-only fields must not call a customer auth endpoint, create a member identity, or write the password to browser storage, URL, or Console.
4. Do not mark Customer member Session green; there is no approved credential authority in R1.

### CUSTOMER_GUEST_FLOW

1. Start with a clean Customer profile and load the current menu.
2. Browse categories/products, configure an item/combo, add it to cart, reload, and confirm the non-authoritative cart draft behaves as designed.
3. Continue to Guest checkout without member login. Confirm login is not a prerequisite.
4. Submit only against an authorized acceptance backend. If the result is unknown, read back the same submission identity and do not create a second order.
5. Confirm the UI can return to browsing/orders and that opening the Member screen does not interrupt Guest ordering.
6. Run the repository Customer test/build gate and record the exact counts separately from manual browser evidence.

| Browser | CUSTOMER_MEMBER_NOT_WIRED | CUSTOMER_GUEST_FLOW | Credential inspection | Result |
|---|---|---|---|---|
| Safari (macOS) | NOT_RUN | NOT_RUN | NOT_RUN | NOT_RUN |
| iPhone Safari | NOT_RUN | NOT_RUN | NOT_RUN | NOT_RUN |
| Chrome | NOT_RUN | NOT_RUN | NOT_RUN | NOT_RUN |

## 6. Failure and evidence record

For every failed or blocked step record:

- exact source SHA, build ID, Worker version, URL, browser/device version, and timestamp;
- lifecycle code and surface;
- HTTP status plus safe error code only;
- whether canonical readback was `AUTHENTICATED`, `UNAUTHORIZED`, `UNKNOWN`, or unavailable;
- sanitized screenshot/recording with all credential values redacted;
- whether any business mutation was attempted or accepted.

Stop immediately on authority split, credential exposure, unauthenticated mutation, stale authenticated UI after failed readback, or a remembered credential that survives `FORGET_DEVICE`. MFP Mobile formal order transport remains a separate blocker while it returns `REMOTE_OFF_LAN_COMMAND_PATH_NOT_IMPLEMENTED`; this identity pack must not replace it with browser-local order authority.
