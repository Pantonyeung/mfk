# MFK ADMIN V3 + C50 SECURITY INTEGRATION HANDOFF｜2026-10-05

Status: DEPLOYED / PUBLIC_IDENTITY_VERIFIED / PHYSICAL_NOT_VERIFIED

Verified implementation checkpoint: `808f1e564a55936b15c2a0e70e4b3f478a8a8451`

Objective: prepare one Admin release candidate using the complete V3 UI donor `c77d7ef60964d1b5eb39ebd4bd855afd113f3382` over the existing C50 backend/security base `c50c19aa88a9bdb3874c7513bb7f51493a9beb87`.

Required sequence:

1. Import the exact V3 UI donor as a reviewable source checkpoint.
2. Replace legacy V3 header-token authentication with the C50 24-hour HttpOnly cookie and remembered-device contract.
3. Make canonical, Draft, publish, version and read-model requests use same-origin cookie transport with bounded session readback; no browser-readable session token.
4. Build V3 assets while deploying the unchanged existing `v2admin/worker.ts` backend and existing Cloudflare bindings.
5. Run focused auth/authority tests, full V3 tests, V2 Admin regression, typecheck and both builds.
6. Verify no Keeta, provider, DO/R2 identity, migration, Customer or transaction diff.
7. Stop at a clean exact source candidate. No deploy without a new exact-SHA Owner `PROMOTE`.

Completed source evidence:

- Complete reviewed V3 client restored over C50.
- 24-hour HttpOnly cookie login, remembered-device Continue, logout and bounded 401 readback connected.
- V3 client, Worker source and uncached release manifest must agree before login or data presentation.
- Canonical configuration must complete a fresh read before menu, categories, products or prices are shown; failed refresh hides cached data.
- Existing `mfk-admin` Worker is the only runtime; V3 duplicate Worker/provider/Pages runtime removed.
- No new database, Durable Object, R2 bucket, namespace, migration or service.
- Keeta long-lived runtime and token auto-refresh modules have zero diff from C50.
- V3 40/40 files and 587/587 tests green; V2 Admin 46/46 files and 354/354 tests green; typecheck, both builds and Wrangler dry-run green.

Deployment evidence:

- Deployed source: `f862f50699a462988ac79127275416145362266c`
- Cloudflare Version ID: `52d7fa7f-4e88-4880-a6b5-3169e2ed43fe` at 100% traffic
- Rollback deployment Version ID: `351cf28b-7c9c-4120-acba-747f137bc33e`
- Public health, release manifest, no-store shell, exact V3 bundle and unauthenticated `401` readback passed
- Exact deployed source pushed to `origin/work/MFP-ADMIN-V3-C50-INTEGRATION-2026-10-05`
- No main merge; no physical Safari/login/data-mutation acceptance

Next action: Owner physical acceptance when available. Any source fix requires a new exact candidate and redeploy; final merge remains separately gated.

Acceptance requires Category and Product UI source, server Draft save/readback, explicit publish/readback, release identity, cache replacement behavior and cookie-session reconstruction to be covered by automated evidence. Physical browser acceptance remains separate and must not be invented while the Owner is away from the computer.

---

# Historical MFK CURRENT HANDOFF｜2026-10-02

Status: CURRENT / CONTROLLING HANDOFF

Controlling authority:
`docs/governance/MFK_UNIFIED_SURFACES_R1_AUTHORITY_2026-10-02.md`

Commander:
`COMMANDER_CURRENT.md`

Execution:
- Branch: `feat/MFK-UNIFIED-SURFACES-R1-2026-10-02`
- Draft PR: #627
- Foundation: `0223513a2142b02554fd6ff61808b871af8b5bbd`
- Latest main must be fresh-read before every execution restart.

## Current owner-locked product target

ADMIN
- Admin Desktop
- Admin Mobile / Owner Surface

SMT
- SMT Desktop
- SMT Mobile / Handheld

Independent Owner App and independent SMM are cancelled as final product identities.

Legacy workers remain temporarily live:
- `mfk-owner`
- `mfk-smm-web`

No decommission until physical verification and separate Owner approval.

## Current execution objective

UNIFIED SURFACES R1 — IMPLEMENTATION + DIRECT DEPLOY ACCEPTANCE

Sequence:
1. Fresh audit PR #627 + latest main + PR #623 foundation.
2. Integrate latest main safely.
3. Lock implementation contracts.
4. Admin Mobile integration into `v2admin`.
5. SMT Handheld integration into `v2local`.
6. SMM transitional compatibility adaptation.
7. Public SMT auth/worker hardening.
8. Diagnostics adaptation.
9. Relevant tests + exact-head CI.
10. Exact source SHA lock.
11. Acceptance deploy Admin.
12. Acceptance deploy public SMT.
13. Runtime identity readback.
14. Desktop/mobile physical browser acceptance.
15. Update evidence.

## Authority boundaries

Admin Mobile:
- same Admin auth/session
- same canonical readback
- same permission/audit/publish/diagnostics
- no dependency on `mfk-owner` / Owner runtime API

SMT Handheld:
- same Store Kernel / transaction authority as Desktop
- same Pricing / Order / Fulfillment / Print authority
- same SMT projection / HeadSeq semantics
- no SMM formal authority
- no new `SMM_INTENT_STORE` dependency

Public SMT:
- authenticated public surface only
- no anonymous business mutation
- acceptance token is not staff identity
- Browser/Cloud is not Formal Order Authority

## PROMOTE scope already granted

Owner has explicitly granted `PROMOTE` for acceptance deployment inside PR #627 after safe main integration and GREEN source tests.

Authorized:
- existing Admin Worker acceptance deploy
- existing SMT public Worker acceptance deploy
- required candidate resource provisioning under existing contracts
- exact identity readback
- browser physical acceptance
- bounded fix / re-test / redeploy loops within the same scope

Still separately gated:
- final PR merge
- final hostname cutover
- OTA completion
- legacy decommission

## First restart check

Before any source edit:
- verify live main
- verify PR #627 head/base
- verify PR #623 foundation
- verify controlling authority remains 2026-10-02
- confirm no runtime conflict from main integration

If conflict:
`BLOCKED — RUNTIME_CONFLICT`

If governance documents disagree again:
`BLOCKED — GOVERNANCE_DRIFT`

## Required status language

Only:
- SOURCE_VERIFIED
- DEPLOYED
- PHYSICAL_VERIFIED
- BLOCKED
- FAILED

MILESTONE:
`MFK_UNIFIED_SURFACES_R1_CONTROL_AUTHORITY_READY_2026_10_02`

---

Historical handoff lineage dated 2026-09-30 and earlier is retained in Git history and its dated authority documents. It is not the current execution entry point where it conflicts with the 2026-10-02 Unified Surfaces R1 authority.
