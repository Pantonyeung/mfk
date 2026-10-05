# MFK Wave 1 WIP source handoff | 2026-10-05

Status: WIP / NOT SOURCE_ACCEPTABLE. This is source preservation, not a completed Device Bootstrap or Config Projection acceptance.

Work-ID: MFK-VERTICAL-SLICE-1-CASH-ORDER-R1
Branch: work/MFK-S4-FRONTLINE-OPERATIONS-R1
Exact source BASE: 4e0b84d5828c4787f4b6167ca6df869bd5c53d0a
Implementation decision: https://github.com/Pantonyeung/mfk/issues/660#issuecomment-5991477998
Handoff authority: https://github.com/Pantonyeung/mfk/issues/660#issuecomment-5992387504

The Owner explicitly instructed this same Worker to commit/push the existing uncommitted product and test bytes once, preserve failures, and keep a Draft PR. This bounded source-publication instruction supersedes historical no-push instructions for this WIP only. It does not permit a functional repair, test-expectation change, deployment, OTA, merge, force push, Cash Order execution or Wave 2. The exact WIP commit and Draft PR number are recorded in the corresponding #660 handoff comment; use that exact commit as the Cloud Worker's starting point, not a later moving branch tip.

## Preserved source and test inventory

- `carrier/android/app/src/main/java/com/morefunos/smt/MainActivity.java`
- `carrier/android/app/src/main/java/com/morefunos/smt/storekernel/business/FormalAdminConfigProducer.java`
- `carrier/android/app/src/main/java/com/morefunos/smt/storekernel/business/FormalAdminConfigSourceClient.java`
- `carrier/android/app/src/main/java/com/morefunos/smt/storekernel/business/FormalCheckoutRoomSecurityProducer.java`
- `v3admin/worker.ts`
- `v3smt/src/security-port.ts`
- `v3smt/src/security-runtime.ts`
- `carrier/android/app/src/main/java/com/morefunos/smt/storekernel/business/MfpDeviceBootstrapController.java`
- `carrier/android/app/src/main/java/com/morefunos/smt/storekernel/business/MfpNativeConfigProjection.java`
- `carrier/android/app/src/main/java/com/morefunos/smt/storekernel/business/MfpNativeCredentialStore.java`
- `carrier/android/app/src/main/java/com/morefunos/smt/storekernel/business/MfpNativeSecurityProducer.java`
- `carrier/android/app/src/test/java/com/morefunos/smt/storekernel/NativeBootstrapProjectionIntegrationTest.java`
- `contracts/native-config-projection-v1.ts`
- `v3admin/src/device-bootstrap.test.ts`
- `v3smt/src/security-native.test.ts`
- `v3smt/src/security-native.ts`

Additional changes in this handoff commit are documentation/manifest only: COMMANDER_CURRENT.md, HANDOFF_CURRENT.md, .github/mfk-change-manifest.json and this file.

## Source boundaries, not acceptance claims

The WIP adds dedicated device routes to the existing AdminSyncStore/ADMIN_SYNC authority, and server-owned business/security projections of its canonical active configuration. Canonical sourceRevision/sourceFingerprint remain separate from projection schemas/digests. Native storage uses the existing Store Kernel coordinator, Room database and generic aggregate table. A native credential vault is encrypted app-private credential storage, not a second authorization database. Business/security apply is intended to precede ACK. Device trust is intended to be independent of config ACK.

MainActivity now binds the native bootstrap controller and gates existing formal-business admission. This is not a rewrite of Order/Payment/Print cores. React receives intended non-secret authorization/session facts and apply/ACK metadata, not the raw native security aggregate or device credential. These are source intentions requiring independent tests, not native/privacy/physical acceptance.

Known privacy review item: inherited authenticated Admin full-envelope reads are unchanged and historically could place staff/auth fields in browser memory. The new native projection tests do not certify all existing Admin read routes satisfy decision 5991477998. Do not silently declare the entire privacy contract closed; return COMMANDER_DECISION_REQUIRED if remediation exceeds approved scope.

The candidate contains bounded policy choices requiring review: pairing approval TTL 5 minutes, device credential lifetime 30 days, five failed local PIN attempts followed by a 30-second throttle. Offline local staff login uses unexpired native last-known device authorization on transport failure only; remote revocation cannot be observed while offline. Fresh config/formal-business authorization reads fail closed. There is no fixed polling.

## Verification at handoff

Server: **55/55 PASS**, previously executed focused device-bootstrap (10) plus release-acceptance (45) tests. This result is the prior recorded run, not a new exact-WIP rerun; projection digest metadata was subsequently extended with adminFingerprint. Independently rerun the preserved final files before acceptance.

Frontend: **5 FAIL** in src/security-native.test.ts, suite Native security production binding. The original focused three-file run recorded 40 PASS / 5 FAIL. A read-only handoff rerun reproduced the same five failures, with 1 PASS in security-native plus two ERR_WORKER_INIT_FAILED / EINVAL unhandled worker-start errors for security-port.test.ts and security-harness.test.tsx, followed by worker termination timeouts. No expectations or product bytes were adjusted.

1. pairs with transient approval code, receives device facts only and never imports credential
   Error: MFP_SECURITY_NATIVE_REQUIRED

2. rejects verifier/secret dump, wrong tuple, and manufactured session response
   AssertionError: expected MFP_SECURITY_PRIVATE_RESPONSE_FORBIDDEN; received MFP_SECURITY_NATIVE_REQUIRED

3. uses native staff login/result without browser PIN verification or persistence
   Error: MFP_SECURITY_NATIVE_REQUIRED

4. config request returns only same-source apply/ACK metadata
   Error: MFP_SECURITY_NATIVE_REQUIRED

5. device authorization is not a staff session and revoked readback blocks commands
   Error: MFP_SECURITY_NATIVE_REQUIRED

Failure location: security-native.ts:30 runtime-mode guard; the preserved synthetic Android URL is https://appassets.androidplatform.net/runtime/index.html. No guard was weakened or fixture repaired during this handoff.

Native: **NOT VERIFIED**. Android Studio JBR/OpenJDK 21, Android SDK and cached Gradle 9.3.1 exist. Attempts to compile/run :app:testDebugUnitTest -x verifySmtWebBundle failed before successful compilation/test execution because Windows virtual-memory/native allocation was exhausted (OS error 1455, failed mmap/malloc, subsequent JVM OutOfMemoryError). Reduced-memory attempts also failed. This is not a missing-toolchain claim and not a native test PASS. The new Robolectric/Room tests remain unexecuted.

Frontend TypeScript: NOT VERIFIED; the previous tsc --noEmit run ended in V8 Zone Allocation failed out-of-memory. No exact-WIP full regression or build green is claimed.

Physical Android Keystore/AtomicFile persistence, pairing against real Admin, canonical live fetch/apply/ACK, offline login, revoke on a real device and Order/Payment/Print integration remain NOT VERIFIED. No APK/runtime package/deployment/OTA or physical action was produced.

## Commands for independent verification

From v3smt:

    node node_modules/vitest/vitest.mjs run --root ../v3admin src/device-bootstrap.test.ts src/release-acceptance.test.ts --pool=threads --maxWorkers=1 --no-file-parallelism
    node node_modules/vitest/vitest.mjs run src/security-native.test.ts src/security-port.test.ts src/security-harness.test.tsx --pool=threads --maxWorkers=1 --no-file-parallelism
    node node_modules/typescript/bin/tsc --noEmit

From carrier/android with a functioning Java/Android toolchain:

    gradle :app:testDebugUnitTest -x verifySmtWebBundle --no-daemon

These are source/unit verification only. Do not dispatch deployment or OTA workflows.

## Publication, privacy and next step

Before commit, all 16 product/test files were fingerprinted (raw SHA-256 and Git blob IDs). The handoff verifies their raw bytes remain unchanged and staged blobs match that snapshot. Credentials/PINs in test fixtures are synthetic/generated; no live canonical envelope, credential, provider secret, environment file, dependency cache or JVM crash log is to be committed. A scoped credential-pattern/content review is source hygiene, not complete security acceptance.

Generated dependency/test/Gradle caches and JVM error logs remain local and unmodified; repository-local Git exclusions keep them out of the source handoff and normal git-status readback. No local product/test data is deleted.

Push only the original work branch, non-force. PR #662 belongs to the accepted source branch work/MFK-S1-S3-POS-CANONICAL-WIRING-R1 and must remain unchanged. Create a separate Draft PR for this WIP branch against that accepted branch after verifying its head is still the exact BASE. Existing main/release history remains preserved.

Existing GitHub deployment workflows do not authorize deployment here; do not dispatch them. External Cloudflare connected-build side effects are not configured or certified by this WIP publication. Report any observed external check separately; source publication is not a deployment acceptance.

After WIP source handoff, stop this Worker. Commander 5992387504 reserves one Cloud Worker to independently rerun server/frontend, repair only the five frontend wiring failures, then compile/run native unit tests. Do not expand authority/schema, Order/Payment/Print or Cash Order. Final SOURCE_ACCEPTABLE YES/NO remains a separate Commander return.
