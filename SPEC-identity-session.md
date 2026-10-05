# Spec: identity-session｜MFK 單店登入與 Session R1

日期：2026-10-04  
狀態：`OWNER REVIEW REQUIRED`  
Capability Map：`MFK_SINGLE_STORE_CAPABILITY_MAP_R1.md`  
基線：`5b107a08e38b75ec210d0378bece33a5ca63f7b6`

## 1. Objective

為單店 MFK 提供一套足夠落地、可撤銷、唔會由瀏覽器變成第二 authority 嘅登入與 Session 規則。

本 module 只回答四件事：

1. 目前係邊個人、邊部裝置；
2. 佢可進入邊個 surface；
3. Session 是否仍然有效；
4. 正式操作應記錄邊個 operator identity。

本輪成功唔係建立企業 IAM，而係令 Admin、Owner、MFP Pad、MFP Mobile 同 returning Customer 可以安全而簡單地登入、維持 24 小時 Session、撤銷及重新進入。

## 2. Launch assumptions

- 正式店舖固定為 `MF01`；保留 `storeId` 只作現有合約相容及完整性檢查。
- Web Session 絕對有效期為 24 小時，不因持續操作無限延長。
- 「記住我」使用另一個最長 90 日、可撤銷、每次使用後輪替的 remembered-device credential。
- Session 過期後，同一部已記住裝置只顯示「繼續登入」；成功後建立新 24 小時 Session，唔需要再輸入密碼／PIN。
- 清除瀏覽器資料、Private Browsing、主動取消記住裝置、角色停用或憑證更改後，需要正常登入。
- MFP V1 只分「有權使用 POS」與「無權使用 POS」；不建立 Manager-only 或 feature-level RBAC。
- Customer 會員登入屬可選能力；Guest 仍可瀏覽及按 `customer-ordering` 規格落單。今版不因會員服務未接好而封鎖 Customer 基本流程。
- Customer 註冊、OTP、忘記密碼及會員 CRM 不在本 module 內；只接已存在並獲證明的 customer credential authority。
- Keeta API credential、支付憑證及部署 acceptance token 不屬於人員 Session。

## 3. Actors and coarse authorization

| Actor | Surface | V1 權限 |
|---|---|---|
| `ADMIN` | Admin Desktop | 編輯、驗證及正式 Publish 單店設定；查看同步與報表 |
| `OWNER_READ_ONLY` | Admin Mobile / Owner Surface | 只讀報表、歷史、同步及診斷；所有寫入、Publish、退款及設定 mutation 由 Server 拒絕 |
| `MFP_OPERATOR` | MFP Pad / MFP Mobile | 使用完整 POS 操作；價錢調整等操作必須記錄 operator identity，但今版不建立細粒度權限矩陣 |
| `CUSTOMER` | Customer PWA | 只可存取自己身份及自己訂單；Guest 能力由 `customer-ordering` 定義 |

角色與 scope 由 Server 或 MFP 本地正式 staff snapshot 判斷。瀏覽器傳入的 role、permission、storeId 或 UI state 永遠唔係授權證據。

## 4. Session model

### 4.1 Web session

- 適用：Admin、Owner、MFP Mobile、已登入 Customer。
- 使用不透明 Server Session ID；Server 只保存 token hash、actor、device、issuedAt、expiresAt、revocation state。
- Browser 只以 `__Host-mfk_session` cookie 持有 session reference：`Secure; HttpOnly; SameSite=Lax; Path=/`，不可設定 `Domain`。
- JavaScript 不可讀取 Session ID；不可放入 localStorage、sessionStorage、IndexedDB、Zustand 或 URL。
- `GET /auth/session` 只回傳非秘密 Session View，例如 actorId、displayName、role、issuedAt、expiresAt、deviceLabel。
- 所有受保護 mutation 由 Server 再驗證 Session、角色、裝置、唯一店舖及 CSRF／Origin；UI 隱藏按鈕唔等於授權。
- 登入成功必須輪替 Session ID，防止 session fixation。
- 網絡失敗時狀態為 `UNKNOWN`，不可當成仍然授權；正式 Cloud mutation fail closed。

### 4.2 Remembered device

- 使用獨立 `__Host-mfk_remember` cookie；同樣為 `Secure; HttpOnly; SameSite=Lax; Path=/`。
- Server 只保存 credential hash，不保存原文，不保存密碼或 PIN。
- Credential 綁定 actor、device record、單店及到期時間；不得當成正式業務 Session 使用。
- 使用者必須按一次「繼續登入」先換取新 24 小時 Session；頁面唔會靜默自動進入高權限操作。
- 每次成功換取 Session 後輪替 remembered credential；舊 credential 即時失效。
- 主動登出提供「只登出」及「登出並忘記此裝置」；後者撤銷 remembered credential。
- 密碼／PIN 更改、actor 停用、Admin／Owner 角色改動或裝置撤銷後，相關 remembered credentials 全部失效。

### 4.3 MFP Pad local staff session

- 重用現有本地 staff snapshot、PIN verifier 及 operator audit identity。
- 可保存已驗證的 staffId、displayName、role、signedInAt、expiresAt；不可保存 PIN、PIN proof、Cloud Session ID 或可重播秘密。
- App reload、WebView recreation 及前後台切換可恢復仍有效身份，唔要求即時再輸入 PIN。
- 每次恢復都要對照目前本地 staff snapshot；staff 已停用即清除 Session。
- 本地 snapshot 未收到 Cloud 撤銷時，只允許 Session 使用到既有 24 小時 expiresAt；到期後 fail closed 或重新以本地 PIN 登入。
- Pad local assertion 不可用作 Admin、Owner、Customer 或 MFP Mobile 公網驗證。

### 4.4 MFP Mobile

- MFP Mobile 使用 Web Session，透過公開 MFP gateway 直接建立正式訂單，毋須 Pad Accept。
- 正式命令帶入由 Server 解出的 deviceId、staffSessionRef 及 operator identity；Browser 不可自行填寫可信身份。
- Session expired、revoked、unknown 或裝置未授權時，正式命令必須在進入 Store Kernel 前失敗。
- Pad 裝置離線但 Cloud/Mobile 可用時，Mobile Session 與正式落單繼續運作。
- 全面 Cloud outage 下，不在本 module 內建立第二個 Mobile offline auth／order authority。

## 5. Minimal auth flows

### Normal login

```text
輸入 loginId + password/PIN
→ Server 驗證、rate limit、裝置狀態
→ 建立 24h Session cookie
→ 如勾選記住裝置，同時建立 remembered-device cookie
→ Client 重新讀取 /auth/session
→ 進入對應 surface
```

### Returning remembered device

```text
App 開啟
→ /auth/session 回 401 SESSION_REQUIRED
→ /auth/remembered-device 回傳可繼續狀態，不回傳秘密
→ 顯示帳戶名稱／裝置名稱 +「繼續登入」
→ 點擊後交換新 Session 並輪替 remembered credential
→ readback /auth/session 成功先進入系統
```

### Revocation

```text
actor／role／device 被撤銷
→ Server 撤銷 active sessions + remembered credentials
→ 下一個 request 或 session readback 回 401/403
→ Client 清除畫面身份並回 Login
→ 不保留舊權限作離線 browser truth
```

## 6. Threat model and abuse cases

| 風險 | R1 防線 |
|---|---|
| XSS 讀走 token | HttpOnly cookie；token 不進 JavaScript storage；保留／收緊 CSP |
| 偷改 Browser role | Server 每次受保護 request 驗證 actor 與 coarse role |
| Session fixation／重播 | 登入及 remembered-device exchange 都輪替 token；Server 只存 hash |
| 暴力猜 PIN／密碼 | Login endpoint 使用共享 rate limit；同一 actor、IP、device 維度限制；錯誤訊息不分辨帳戶是否存在 |
| CSRF | SameSite cookie、Origin allowlist；正式 mutation 使用 CSRF token 或等效雙重驗證 |
| 已停用員工繼續操作 | Cloud Session 即時撤銷；Pad 在 config apply／恢復時重驗本地 snapshot，最遲在 24h 到期 fail closed |
| Owner 嘗試寫資料 | Server 回 `403 OWNER_READ_ONLY`；不可只靠 UI disabled |
| Session service timeout | 顯示 `UNKNOWN`／重新連線，正式 Cloud mutation唔當成功 |
| Log 洩漏 | 日誌只記 actorId、deviceId、事件、結果、時間；不記密碼、PIN、cookie、token 或 proof |

## 7. Existing-source disposition

| 現有資源 | 判定 | R1 用法 |
|---|---|---|
| `contracts/staff-auth-v1.ts` | `KEEP + NARROW` | 重用 PIN verifier、staff identity、active 狀態；今版不得發出 `MULTI_STORE` scope |
| `v2local/src/runtime/staff-auth.ts` | `REPAIR` | 保留「不保存 PIN」及 snapshot revalidation；加入 expiresAt，避免無限期本地登入 |
| `v2admin/src/admin-browser-session.ts` | `RECOMPOSE` | 保留 UI Session View；移除 browser-readable sessionToken 及 custom-header auth |
| `v2admin/worker.ts` 現有 Admin／Owner session | `REPAIR` | 保留 server-side hashed lookup、challenge 及 revoke seam；10 年 expiry 改為 24h Session + 獨立 remembered device |
| MFP V3 A2 `security-port.ts` donor | `KEEP AS DONOR` | 重用 deviceId、staffSessionRef、expired/revoked/unknown fail-closed contract；把 12h 改為本 Spec 的 24h，移除多店 scope 假設 |
| `v2customer` Phone + Password UI | `KEEP UI / NOT WIRED` | 保留 presentation；未有 credential authority 前唔假裝登入、註冊或 recovery 已完成 |
| 獨立 Owner App／SMM auth authority | `DROP AS NEW AUTHORITY` | 只可作 UI donor；統一落 Admin Owner Surface 與 MFP Mobile Session |

## 8. Tech stack

- TypeScript、React、Vite；沿用目前各 surface 技術棧。
- Cloudflare Worker／現有 server authority 保存 hashed Session 與 remembered-device records。
- Web Crypto；沿用 `PBKDF2-SHA256` staff PIN verifier，唔引入新 auth dependency。
- MFP Pad 沿用本地 staff snapshot／Android WebView Runtime；唔建立第二個 Cloud account database。
- 單店常數／allowlist 為 `MF01`；request 帶其他 storeId 時 fail closed。

## 9. Project structure

```text
contracts/
  staff-auth-v1.ts              Existing staff credential projection
  identity-session-v1.ts        New shared Session states and safe Session View
v2admin/
  worker.ts                     Server Session, remembered device, revoke, rate limit
  src/                          Admin + Owner Surface login/readback UI
v2local/
  src/runtime/staff-auth.ts     Pad local staff Session adapter
  src/presentation/             Pad Login / Continue / Session badge
v2customer/
  src/                          Optional Customer login + remembered-device UI
v3admin/, MFP V3 donor branch   Donor only; extract contracts, do not introduce another auth engine
```

Exact implementation file list由下一階段 Plan 鎖定；不得因本結構圖而擴闊到 Runtime 以外的新平台。

## 10. Code style

共享合約只暴露安全狀態，不把 credential 放入 UI model：

```ts
export type IdentitySessionState=
  |'AUTHENTICATED'
  |'EXPIRED'
  |'REVOKED'
  |'UNAUTHORIZED'
  |'UNKNOWN';

export interface IdentitySessionView {
  readonly actorId:string;
  readonly displayName:string;
  readonly role:'ADMIN'|'OWNER_READ_ONLY'|'MFP_OPERATOR'|'CUSTOMER';
  readonly deviceId:string;
  readonly storeId:'MF01';
  readonly issuedAt:string;
  readonly expiresAt:string;
}
```

規則：immutable input/output、明確 state union、結構化 error code、金鑰／token 不進 domain object、唔用 role string shortcut 繞過 Server authorization。

## 11. Commands

```powershell
npm --prefix v2admin test -- src/staff-auth-sync.test.ts src/admin-canonical-normal-browser.test.ts
npm --prefix v2admin run build
npm --prefix v2local test -- src/runtime/staff-auth.test.ts src/presentation/staff-auth-ui.test.tsx
npm --prefix v2local run build
npm --prefix v2customer test
npm --prefix v2customer run build
npm --prefix v3admin run test
npm --prefix v3admin run typecheck
npm --prefix v3admin run build
git diff --check
```

Plan 階段要先以 focused RED 證明 browser token persistence、超過 24h Session、Owner write 及 revoked MFP command 被正確拒絕，再開始 Runtime 修改。

## 12. Testing strategy

- Contract tests：state、timestamp、storeId、role、device binding、24h 上限。
- Worker tests：cookie flags、login、continue、rotation、logout、revoke、rate limit、CSRF、generic errors。
- Admin/Owner tests：Owner 所有 write endpoints 均為 403；Admin Session readback 後先可進入 mutation UI。
- MFP Pad tests：reload 恢復、不保存 PIN、24h 過期、disabled staff 清除、operator audit identity。
- MFP Mobile tests：expired/revoked/unknown 在 Store Kernel submit 前 fail closed；正常 Mobile 不需要 Pad acceptance。
- Customer tests：Guest 不被 login 阻塞；returning user 只需點「繼續登入」；Private Browsing／清 storage 要正常登入。
- Browser acceptance：Safari、iPhone Safari、Chrome；reload、第二 tab、background/foreground、清 cookie。
- Security regression：source scan 證明 auth token 不寫入 localStorage/sessionStorage/IndexedDB、URL 或 log。

## 13. Boundaries

### Always

- 所有 protected request 都在 Server／正式本地 authority 驗證身份及角色。
- Session、remembered credential、logout、revoke 都要 canonical readback。
- 登入、登出、撤銷、拒絕及角色改動寫安全 audit event，但不記 credential。
- 密碼／PIN 只經 TLS 傳送並以既有 verifier 驗證；不保存明文。
- 測試 Safari reload、background/foreground 與 stale browser storage。

### Ask first

- 改 credential algorithm、staff schema 或 customer identity store。
- 新增 dependency、Passkey、OTP、SMS／Email provider。
- 改 CORS、cookie domain、session duration 或 remembered-device 90 日上限。
- 建立 customer registration／password recovery。

### Never

- 不在 localStorage、sessionStorage、IndexedDB、Zustand、URL 或 log 保存 Web Session token、password、PIN 或 remembered credential。
- 不建立多店 role／scope、SSO、OAuth provider、企業 IAM 或細粒度 POS RBAC。
- 不把 deployment acceptance token 當 staff identity。
- 不由 UI role、button visibility 或 doorbell 推斷正式授權。
- 不因 Identity module 重寫 Order、Pricing、Payment、Print、Keeta 或 Customer business authority。

## 14. Success criteria

1. 所有 Web Session 最長 24 小時，測試可證明第 24 小時後失效。
2. 同一部 remembered device 在 Session 過期後只需點一次「繼續登入」。
3. Remembered credential 每次使用後輪替，舊值不可重播。
4. Browser storage 及前端 bundle 找不到正式 credential/token persistence。
5. Admin 可以寫入；Owner 相同 API mutation 全部由 Server 拒絕。
6. 任何已授權 MFP operator 可使用 V1 POS 功能，唔加入 Manager-only 權限矩陣。
7. MFP Pad reload 後可恢復未過期 operator identity，而且從未保存 PIN。
8. 停用員工或撤銷裝置後，下一次可取得正式 readback 時立即失效；Pad 最遲在 24 小時邊界 fail closed。
9. MFP Mobile 正常 Session 可以直接送正式命令，毋須 Pad Accept。
10. expired、revoked、unknown Mobile Session 在 Store Kernel 收到命令前被拒絕。
11. Customer Guest 基本流程不因會員登入未接線而被封鎖。
12. 登入暴力測試觸發共享 rate limit，而且錯誤訊息不洩漏帳戶存在與否。
13. Safari／iPhone Safari／Chrome 的 Session readback、reload、logout 及 remembered-device 行為一致。
14. 沒有多店 UI、切店 API、`MULTI_STORE` Session 或跨店角色被新增。

## 15. Open questions

沒有阻塞本 Spec 的 Open Question。

90 日 remembered-device 上限係本輪落地預設；Owner 可在批准 Spec 時改為其他固定日數，但不可改成永久有效。
