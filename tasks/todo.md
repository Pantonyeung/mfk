# identity-session R1 task list

Spec：`SPEC-identity-session.md`  
Plan：`tasks/plan.md`

## Task 1: 建立共享單店 Session contract 及 RED guards

**Description:** 新增只包含安全 Session View、狀態、actor role、MF01 binding、24 小時 lifetime validation 嘅共享合約；先以測試鎖死 token fields、`MULTI_STORE` 同超長 Session。

**Acceptance criteria:**

- [x] Contract 只接受 `ADMIN | OWNER_READ_ONLY | MFP_OPERATOR | CUSTOMER` 及 `MF01`。
- [x] 大於 24 小時、無效時間、unknown role、跨店 identity 全部 fail closed。
- [x] Safe Session View schema 不包含 token、password、PIN、proof 或 cookie value。

**Verification:**

- [x] `npm --prefix v2admin test -- src/identity-session-contract.test.ts` — 15/15 PASS
- [x] `npm --prefix v2admin run build` — PASS（既有 chunk-size warning）
- [x] `git diff --check`

**Dependencies:** None

**Files likely touched:**

- `contracts/identity-session-v1.ts`
- `v2admin/src/identity-session-contract.test.ts`

**Estimated scope:** Small

## Task 2: 實作 24 小時 HttpOnly Web Session vertical slice

**Description:** 在現有 canonical Worker session storage 上改成 24 小時 server session及 `__Host-mfk_session` cookie；建立 login、readback、logout，先保留 remembered device 未接。

**Acceptance criteria:**

- [x] Login 成功回 Set-Cookie，具 `Secure; HttpOnly; SameSite=Lax; Path=/`，沒有 `Domain`。
- [x] Session ID 輪替並只以 hash 保存；24 小時後 readback 為 401。
- [x] Logout 撤銷 server record及過期 cookie；Login使用共享rate limit、mutation驗證Origin／CSRF，錯誤回應不洩漏帳戶存在與否。

**Verification:**

- [x] `npm --prefix v2admin test -- src/identity-session-worker.test.ts src/hosting-h1.test.ts` — 14/14 PASS
- [x] `npm --prefix v2admin run build` — PASS（既有 chunk-size warning）
- [x] Source scan 無新 `x-mfk-*-session` client contract。

**Dependencies:** Task 1

**Files likely touched:**

- `v2admin/worker.ts`
- `v2admin/src/identity-session-worker.test.ts`
- `v2admin/src/hosting-h1.test.ts`

**Estimated scope:** Medium

## Task 3: 實作 remembered-device exchange、rotation 及 revoke

**Description:** 在相同 canonical Worker authority 加入獨立 remembered-device credential；只可換取新 Session，不可直接授權業務 mutation。

**Acceptance criteria:**

- [x] Remember cookie具安全 flags、90 日 hard max、server只存 hash。
- [x] 每次 Continue 成功都輪替 credential；舊值重播為 401。
- [x] Forget device、actor停用、credential改動及角色改動撤銷 remembered record。

**Verification:**

- [x] `npm --prefix v2admin test -- src/identity-session-worker.test.ts` — 14/14 PASS
- [x] `npm --prefix v2admin run build` — PASS（既有 chunk-size warning）
- [x] Focused test證明 remembered credential不能直接通過 protected mutation。

**Dependencies:** Task 2

**Files likely touched:**

- `v2admin/worker.ts`
- `v2admin/src/identity-session-worker.test.ts`

**Estimated scope:** Medium

## Checkpoint A: Contract and authority

- [x] Tasks 1–3 focused tests GREEN（3 files／36 tests）。
- [x] Admin build GREEN（既有 chunk-size warning）。
- [x] Cookie、expiry、rotation、logout、revoke行為已鎖。
- [x] Review exact diff；未開始 Client migration，未部署。

## Task 4: Admin 接入 Login、Continue、Readback、Logout

**Description:** 重組 Admin browser session client，只保存 safe Session View；用 cookie credentials + canonical readback 驅動畫面，移除 localStorage sessionToken。

**Acceptance criteria:**

- [x] 首次登入、remembered Continue、refresh、logout狀態可由 canonical readback重建；UNKNOWN network outcome fail closed。
- [x] localStorage／sessionStorage／IndexedDB完全沒有正式 Web Session credential；只保留 non-secret device ID。
- [x] Safari reload及第二 tab不再依靠舊 browser token判斷身份；startup固定先讀 canonical cookie session，並清除舊 storage token。

**Verification:**

- [x] `npm --prefix v2admin test -- src/admin-canonical-normal-browser.test.ts src/admin-canonical-browser.test.ts`（2 files／16 tests GREEN）。
- [x] Admin完整測試（41 files／314 tests GREEN）及 `npm --prefix v2admin run build` GREEN（既有 chunk-size warning）。
- [ ] Manual local browser：login → reload → logout → continue。`BLOCKED_LOCAL_RUNTIME`：Vite本機沒有Cloudflare Worker／DO cookie authority；已驗證API不可用時只顯示 fail-closed「未能確認登入狀態」，不會用舊資料放行。

**Dependencies:** Task 3

**Files likely touched:**

- `v2admin/src/admin-browser-session.ts`
- `v2admin/src/AdminCanonicalBootstrap.tsx`
- `v2admin/src/admin-canonical-normal-browser.test.ts`
- `v2admin/src/admin-canonical-browser.test.ts`

**Estimated scope:** Medium

## Task 5: 清除 Admin 下游 custom token headers

**Description:** 將 Admin query及sync client改為 cookie transport，保留原有 canonical readback／retry語意，並新增 source firewall 防止 sessionToken復活。Owner於2026-10-05明確鎖定Keeta長連線及token自動刷新不可改，Keeta browser／proxy不屬於本Task。

**Acceptance criteria:**

- [x] Admin query及sync client不再讀 browser sessionToken或發 `x-mfk-admin-session`；source firewall鎖死這兩條路徑復活。
- [x] 401只觸發一次 canonical session readback，readback確認有效先最多retry一次；失敗publish保留outbox但不背景無限flush。
- [x] Keeta browser client、Admin proxy、長連線、provider credential、token自動刷新、payload、OAuth及webhook全部不變。

**Verification:**

- [x] Admin cookie transport focused gate（bounded readback／retry、publish outbox及migration firewall GREEN）。
- [x] Admin完整測試（42 files／319 tests GREEN）及 `npm --prefix v2admin run build` GREEN（既有chunk-size warning）。
- [x] `rg -n "sessionToken|x-mfk-admin-session" v2admin/src/admin-browser-session.ts v2admin/src/admin-query-client.ts v2admin/src/admin-sync-client.ts` 無命中；Keeta依Owner指示保持原樣。

**Dependencies:** Task 4

**Files likely touched:**

- `v2admin/src/admin-query-client.ts`
- `v2admin/src/admin-sync-client.ts`
- `v2admin/src/keeta-live-client.ts`（Owner 2026-10-05明確排除，不修改）
- `v2admin/src/migration-firewall.test.ts`
- `v2admin/src/keeta-admin-proxy.test.ts`（Owner 2026-10-05明確排除，不修改）

**Estimated scope:** Medium

## Task 6: 鎖死 Owner server read-only boundary

**Description:** Owner 使用同一 Web Session authority，但只可讀報表、歷史、同步及診斷；所有舊 Owner mutation route在 Server fail closed。

**Acceptance criteria:**

- [x] Owner safe Session View role固定為 `OWNER_READ_ONLY`；24 小時 canonical HttpOnly cookie readback不暴露token或permission。
- [x] Owner snapshot／channels／sellability／planning read routes成功；sellability、planning、Admin draft、rollback、publish、direct publish／refund等 mutation一律 `403 OWNER_READ_ONLY`。
- [x] 改 UI payload、role、permission或storeId不能提升權限；public Owner route在 Durable Object routing 前拒絕非 `MF01`；Owner browser亦不再保存／傳送legacy session token。

**Verification:**

- [x] `npm --prefix v2admin test -- src/identity-session-worker.test.ts` — 33/33 PASS。
- [x] `npm --prefix v2admin run build` — PASS（既有chunk-size warning）。
- [x] Route matrix列出Owner business、Admin draft／rollback／publish及direct publish／refund mutation並全數拒絕；`v2admin`完整測試42 files／337 tests PASS。
- [x] `v2owner` read-only cookie transport＋same-origin gateway regression（排除需Chromium實機render evidence）62/62 PASS，build PASS。

**Dependencies:** Task 3

**Files likely touched:**

- `v2admin/worker.ts`
- `v2admin/src/identity-session-worker.test.ts`

**Estimated scope:** Medium

## Task 7: MFP Pad local 24 小時 operator session

**Description:** 收窄現有 staff auth：保留不保存 PIN、reload恢復與snapshot revalidation；加入 issuedAt／expiresAt及粗粒度 POS 使用權。

**Acceptance criteria:**

- [x] 已驗證 operator reload可恢復；storage只保存 `staffId`／`signedInAt`／`expiresAt`，不含 PIN／proof／verifier／permission／Cloud token。
- [x] `23:59:59`仍有效，`24:00:00`即時清除；disabled staff在snapshot apply後立即清除；篡改role／permission會由目前staff snapshot覆蓋，延長expiry會fail closed。
- [x] Active MFP operator可使用V1 POS；普通`STAFF`無manager permission亦可進入，無新增Manager-only feature matrix。

**Verification:**

- [x] `npm --prefix v2local test -- src/runtime/staff-auth.test.ts src/presentation/staff-auth-ui.test.tsx` — 2 files／8 tests PASS。
- [x] `npm --prefix v2local run build` — PASS（既有browser externalization及chunk-size warning）。
- [x] Focused time-boundary test覆蓋23:59:59及24:00:00；連同跨Business Day重新登入refund regression共3 files／15 tests PASS。
- [x] Scope regression排除一個與本Task零diff嘅Windows CRLF source-string baseline RED後，90 files／408 tests PASS；完整suite為410 PASS／1 `PRE_EXISTING_GLOBAL_RED`（`smt-owner-print-recovery-a2.test.ts`只接受LF字串）。

**Dependencies:** Task 1

**Files likely touched:**

- `v2local/src/runtime/staff-auth.ts`
- `v2local/src/runtime/staff-auth.test.ts`
- `v2local/src/presentation/StaffAuthGate.tsx`
- `v2local/src/presentation/staff-auth-ui.test.tsx`

**Estimated scope:** Medium

## Task 8: MFP Mobile public auth gateway

**Description:** 在現有 public MFP Worker以service binding／canonical request接同一 Session authority；acceptance token只保護preview，唔再冒充staff identity。

**Acceptance criteria:**

- [x] Mobile可login／continue／readback／logout，並得到safe Session View。
- [x] Gateway不保存帳戶、PIN、password或第二份Session authority。
- [x] expired／revoked／unknown及未授權裝置在任何正式 Store Kernel submit前fail closed。

**Verification:**

- [x] `npm --prefix v2local test -- src/runtime/mfp-mobile-session.test.ts`
- [x] `npm --prefix v2local run build`
- [x] Worker/config source guard證明 acceptance token != staff session。

Source closure：MFP Mobile身份 gateway已接同一`AdminSyncStore` Web Session authority，public config projection亦移除完整`staffAuth`／PIN verifier。現有repo未有安全 off-LAN Store Kernel binding，因此正式 Mobile submit會在任何 browser-local order mutation前以`REMOTE_OFF_LAN_COMMAND_PATH_NOT_IMPLEMENTED` fail closed；本Task沒有建立第二個 Cloud Order authority。

**Dependencies:** Tasks 2–3

**Files likely touched:**

- `v2local/web-acceptance-worker.ts`
- `v2local/wrangler.web-acceptance.jsonc`
- `v2local/src/runtime/mfp-mobile-session.ts`
- `v2local/src/runtime/mfp-mobile-session.test.ts`

**Estimated scope:** Medium

## Checkpoint B: Surface integration

- [x] Tasks 4–8 focused tests GREEN。
- [x] `v2admin`及`v2local` build GREEN。
- [x] Owner mutation route matrix全數403。
- [x] Pad及Mobile共享身份語意但沒有第二 authority。
- [x] Customer Guest ordering相關現有測試仍 GREEN。
- [x] Owner於2026-10-05指示繼續Task 9 source closure；browser acceptance／任何部署仍未執行，需按Task 9 pack另行留證。

## Task 9: 跨 surface credential guard及 acceptance pack

**Description:** 加入一個窄範圍 regression guard，掃描 Web clients嘅client-readable credential persistence；整理本地browser acceptance步驟，唔在此task部署production。

**Acceptance criteria:**

- [x] Admin、Owner donor、MFP Mobile、Customer source無正式credential寫入localStorage／sessionStorage／IndexedDB／URL／log；新增跨surface firewall，並修正Admin員工PIN草稿原本會寫入localStorage嘅漏洞。
- [x] Safari、iPhone Safari、Chrome checklist覆蓋login、continue、reload、second tab、background、logout及forget-device；實體browser結果全部明確保持`NOT_RUN`。
- [x] Customer member login保持`NOT_WIRED`；Guest flow通過165項Customer回歸。

**Verification:**

- [x] `npm --prefix v2admin test` — 44 files／348 tests PASS。
- [x] `npm --prefix v2admin run build` — PASS（既有chunk-size warning）。
- [x] `npm --prefix v2local test` — 421 PASS／1 `PRE_EXISTING_GLOBAL_RED`（Windows CRLF source-string baseline：`smt-owner-print-recovery-a2.test.ts`）；排除該零diff檔案後92 files／419 tests PASS。
- [x] `npm --prefix v2local run build` — PASS（既有browser externalization及chunk-size warning）。
- [x] `npm --prefix v2customer test && npm --prefix v2customer run build` — 165 tests PASS；build PASS。

**Dependencies:** Tasks 4–8

**Files likely touched:**

- `v2admin/src/identity-session-storage-firewall.test.ts`
- `docs/implementation/MFK_IDENTITY_SESSION_R1_ACCEPTANCE.md`

**Estimated scope:** Small

## Checkpoint C: Plan complete

- [x] Tasks 1–9 source acceptance完成；實體browser acceptance仍按pack標示`NOT_RUN`。
- [x] Exact HEAD、changed files、test/build evidence於Task 9 handoff記錄。
- [x] 未做項目明確標示，Customer membership保持`NOT_WIRED`，唔作假 GREEN。
- [x] 無新增multi-store、SSO、OTP、細粒度 POS RBAC或第二Auth Engine。
- [x] 未merge、deploy、OTA或production cutover；任何後續promotion仍需按現行Owner authority及exact identity留證。
