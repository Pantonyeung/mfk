# Implementation Plan: identity-session｜MFK 單店登入與 Session R1

日期：2026-10-04  
狀態：`OWNER REVIEW REQUIRED`  
Spec：`SPEC-identity-session.md`  
Base：`2f78b83bff28fdb8fc7ca929fd60f624e5266b49`

## Overview

以現有 V2 Runtime 加 V3 A2 donor 為基礎，先建立單店共用 Session contract，再把現有 Admin／Owner 十年 browser token 改成 24 小時 HttpOnly cookie，加 remembered-device rotation；之後接 Admin、Owner read-only、MFP Pad 及 MFP Mobile。Customer 首版維持 Guest 正常落單，直至存在正式 customer credential authority，唔以 UI 或假 backend 冒充會員登入完成。

今次不建立新 App、第二 Auth Engine、細粒度 RBAC、多店身份或 Customer CRM。

## Current evidence

- `contracts/staff-auth-v1.ts` 已有 staff identity、PIN verifier 及 active flag，可以收窄重用。
- `v2local/src/runtime/staff-auth.ts` 已可保存已驗證身份而不保存 PIN，但未有 24 小時 expiresAt。
- `v2admin/src/admin-browser-session.ts` 目前把 `sessionToken` 放入 browser storage 並以 custom header 發送。
- `v2admin/worker.ts` 已 hash token 作 server lookup，但 Admin／Owner Session 目前最長十年。
- MFP V3 A2 donor 已有 deviceId、staffSessionRef、expired／revoked／unknown fail-closed seam，但 production authority 未接通。
- `v2customer` 只有 Phone + Password presentation；測試明確證明 login、activation、recovery 尚未接線。

## Architecture decisions

1. **One canonical web-session authority.** Admin、Owner、MFP Mobile 共用同一 server-side Session model；各 hostname 只持有自己嘅 `__Host-` cookie，不各自建立身份資料庫。
2. **Cookie is transport, readback is UI truth.** Client 只讀 safe Session View；唔持有 token string。
3. **Session and remembered device are separate.** Session 24 小時；remembered-device 90 日上限、每次交換輪替、可撤銷，唔可直接執行業務 mutation。
4. **Owner authorization is server-enforced read-only.** 移除 Owner sellability／planning 等 mutation shortcut，唔靠 disabled button。
5. **MFP V1 coarse access.** Active operator 登入後可用 POS；唔建立 Manager-only 或 feature permission matrix。所有例外操作仍記 operator identity。
6. **Pad local assertion remains local.** 保存非秘密 operator identity + expiresAt；唔把 Pad local assertion當 Cloud credential。
7. **MFP Mobile uses the same authority through a gateway binding.** Public worker只轉交／驗證 canonical session，唔保存第二份帳戶或密碼。
8. **Customer member login is honest-unavailable for launch.** Guest ordering remains usable；Customer remember-me 等正式 credential authority 另行批准後才接。

## Dependency graph

```text
Task 1 Shared contract + RED guards
        ├── Task 2 Web Session cookie authority
        │       └── Task 3 Remembered-device exchange
        │               ├── Task 4 Admin login/readback UI
        │               │       └── Task 5 Admin downstream client cleanup
        │               ├── Task 6 Owner server read-only boundary
        │               └── Task 8 MFP Mobile auth gateway
        └── Task 7 MFP Pad local 24h session

Tasks 4-8
        └── Task 9 Cross-surface security regression + acceptance pack
```

## Task list

完整 acceptance、verification、dependency 及 file allowlist 記錄於 `tasks/todo.md`。

### Phase A: Contract and server authority

- Task 1：共享單店 Session contract + 第一批 RED guards
- Task 2：24 小時 HttpOnly Web Session vertical slice
- Task 3：90 日 remembered-device exchange + rotation

### Checkpoint A

- 所有 cookie／expiry／rotation contract tests GREEN。
- Browser source 不再需要讀取新 Session token。
- 未接 Client 前，現有 production 路徑保持不變；不部署。

### Phase B: Existing surfaces

- Task 4：Admin Login／Continue／Logout 接 canonical cookie session
- Task 5：Admin query／sync／Keeta client 移除 custom token header
- Task 6：Owner server read-only Session boundary
- Task 7：MFP Pad local 24 小時 operator session
- Task 8：MFP Mobile public auth gateway

### Checkpoint B

- Admin、Owner、Pad、Mobile focused tests及 build GREEN。
- Owner mutation 全部 403。
- Mobile expired／revoked／unknown 在 Store Kernel 前 fail closed。
- 仍然沒有第二 Auth／Order authority。

### Phase C: Closure

- Task 9：跨 surface credential-persistence guard + browser acceptance pack

### Checkpoint C

- Safari、iPhone Safari、Chrome 驗證 Login、Continue、reload、background／foreground、logout、forget-device。
- Guest Customer 流程無回歸。
- Customer membership 仍明確 `NOT_WIRED`，未被錯報完成。
- 完成後只可報 `SOURCE_VERIFIED`；deploy／physical／cutover 需要另外批准及證據。

## Parallelization

- Task 1→2→3 必須順序，因為共用 contract 同 Worker authority。
- Task 7 可在 Task 1 完成後獨立進行，但為避免同一時間改動權限語意，本次執行仍建議順序完成。
- Tasks 4、6、8 共用 Session authority，不應在未鎖 cookie contract 前並行修改。
- 本計劃不授權多 agent 同時改同一 Worker。

## Risks and mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Admin／Owner custom-header token 被漏改 | High | Task 5 全 repo source guard；任何 client-readable token match 即 RED |
| Cookie 跨 hostname 無法共用 | High | 各 hostname 持有 `__Host-` cookie；gateway 經 service binding 查同一 canonical authority |
| Worker 單檔過大、Task 互相踩線 | Medium | Session helper集中在同一 bounded section；每個 task 只改一種行為並即時 focused test |
| Owner 舊 mutation 路徑仍可寫入 | High | Server matrix test列舉所有 Owner mutation routes並要求 403 |
| Pad revocation離線期間未即時到達 | Medium | 每次 snapshot apply／restore重驗；24 小時 hard expiry；不宣稱即時 Cloud revocation |
| V3 A2 donor被當 production binding | High | 只抽 contract／test語意；沒有正式 binding 就維持 `UNKNOWN/UNAUTHORIZED` |
| Customer login UI 被誤當已完成 | Medium | 保留 disabled／NOT_WIRED guard；Guest path regression test |
| Scope 再膨脹成 IAM／多店 | High | Manifest allowlist、single-store contract、禁止 `MULTI_STORE`／SSO／OTP guard |

## Open questions

沒有阻塞 Task 1–8 的技術問題。

Customer 目前沒有正式 credential authority；本計劃預設單店首版以 Guest Ordering 落地，會員 Login／Registration／Recovery 留到 `customer-ordering` capability 再作 Owner decision。這是明確 defer，不是假裝完成。

## Definition of done for this plan

- Tasks 1–9 全部 acceptance 及 verification 完成。
- Spec 14 項成功標準中，Customer member-only 部分標為正式 defer；Guest flow 必須 GREEN。
- 冇 Web credential 落入 client-readable storage／log／URL。
- 冇新增多店、細粒度 POS RBAC、Customer CRM 或第二 Auth Engine。
- Exact HEAD、changed files、focused tests、build、未驗證項目清楚列出。
- 未經 `PROMOTE` 不 merge、deploy、OTA 或切 production routing。
