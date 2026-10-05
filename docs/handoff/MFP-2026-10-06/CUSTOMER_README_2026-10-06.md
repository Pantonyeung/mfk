# MFP Customer 完整成果交接｜2026-10-06

已完成並經 W2 獨立 combined QA **ACCEPT** 的產品來源為 `b4ae57a86d187bd58427ef6d09e487464da316b5`。本分支完整保留其原提交及 ancestry；其上的交接提交只新增本目錄文件、測試重跑資料與合成資料截圖，不改產品程式。

Owner 於 **2026-10-06 06:23 HKT** 明確要求：「所有工作上載GitHub，我讓其他worker接手」。本次僅將既有完成成果正常 push 至 `Pantonyeung/mfk` 新分支及開 Draft PR；不 merge、deploy、OTA、force push，不修改 hosting 或 credentials。這項新指示取代本 Customer 成果先前的 local-only／no-push 限制，不擴大正式發布或交易授權。

## 取件位置與 PR stack

- 成果分支：`work/MFP-CUSTOMER-COMBINED-HANDOFF-2026-10-06`。
- 新 Draft PR 基底：`work/MFP-CUSTOMER-OPTION-CONTRACT-CORRECTION-2026-10-06`，fresh-read 精確 SHA `ce790390d7683180792f88f77fad2bc96e28b2d1`。
- [PR #665：Customer consumer 接線](https://github.com/Pantonyeung/mfk/pull/665)，凍結 SHA `b17d874ee0d4dafa6515c582594cae917ec38aa5`，基底 main。
- [PR #668：defaults／grouped child contract](https://github.com/Pantonyeung/mfk/pull/668)，凍結 SHA `ce790390d7683180792f88f77fad2bc96e28b2d1`，基底 #665 分支。
- 本次 fresh-read main：`4ebc70dcc1f1bb74647440e5658d364611fe2c2e`，仍為 #663 merge。
- 已 fresh-read [Commander #660](https://github.com/Pantonyeung/mfk/issues/660)、root `AGENTS.md`、Commander／Handoff／change-control。舊指引的歷史分支／local-only 限制不應被當成本次 Owner 明確上載指示的否決；原有單一 Store Kernel／Order／Pricing authority 及禁止固定 business polling 仍保留。

依次檢視 **#665 → #668 → 本 Customer combined Draft PR**。本 PR 以 #668 分支作基底，避免將已上載的 consumer／contract 修正再次列為本次新增 diff。若日後 base 分支被重写或移動，先核對 exact SHA 與 ancestry；不要以 reset、force push 或再次 cherry-pick 來「對齊」。

## 已包含的 worker 提交：不要重複 cherry-pick

| 工作 | 原來源 SHA | 本 combined 中的 SHA | 覆核 |
|---|---|---|---|
| Worker5 child UI | `7ced1bb050681119668e5e868dca168abbd34551` | 同一原 SHA | W1 ACCEPT |
| Worker3 donor edit／reorder | `b15644c922194c2f0284ad251d804ede71e8a763` | `60012fa88c5783ea857962b7a764b903fb85e306` | W2 ACCEPT |
| Worker4 V2／V3 Admin history projection | `c2ac2a82c911df7b3a4d604d600195d9efd75e29` | `9f39d794e3a57b6f58bec7daf8cb8b96ce5b6a8c` | W2 ACCEPT |
| Main SINGLE/max2 界面修正 | parent `9f39d794e3a57b6f58bec7daf8cb8b96ce5b6a8c` | `b4ae57a86d187bd58427ef6d09e487464da316b5` | W2 final combined ACCEPT |

W3／W4 以 `cherry-pick -x` 保留來源對照。**W3、W4、UI 都已在 `b4ae57a8` 的 ancestry，接手後不可再 cherry-pick 一次。** `9f39d794` 是加上 main-control 修正之前的保留 checkpoint；最終產品候選是 `b4ae57a8`。請用 `git log ce790390..b4ae57a8`、commit body 及 [manifest](CUSTOMER_MANIFEST_2026-10-06.json) 核對。

## 已完成的使用者行為

1. V3 Customer 沿用現有 UI、Customer port、cart／submit identity／same-ID readback 流程。Catalog 讀不到或 provider 未接上時維持 unavailable；不以 preview 資料假裝正式 menu／訂單結果。Submit timeout／reload 保留同一 identity，不重複建單。
2. V2／V3 Admin 現有 public menu projection 保留 product-link defaults、option type／min／max、explicit empty 及 grouped child options。只有省略的組別套 defaults；明確的 per-set `[]` 保留使用者清除意圖。
3. Combo 選中的 PRODUCT child 可在原界面內修改自己的 options。即使 main／addon 使用同一 product 與相同 local IDs，也依完整 `poolId/groupId/subPoolId/choiceId` 區分，不互相覆寫。保留 required／max、SINGLE replacement、MULTI 上限和 Clear；未完成 required 選項時 Add 不可用。
4. 既有 V2 donor cart edit／reorder 保留 main／addon grouped choices、explicit clears、quantity／note／variation；main 選項改動會更新其 intent，價格不重複收取。舊 addon-only、grouped 欄位省略的資料仍走原相容路徑。
5. 兩個現有 Admin history projectors 保留 grouped fields、root／child explicit empty 與 captured order 金額／labels。歷史單不以新 menu 重算；reorder 是新的 current-menu draft，真正 published price 改變時仍須確認，不以本次修正抹掉正常提示。
6. Main option control 在 published `selection=SINGLE,max=2` 時依既有 SINGLE type rule 替換上一個選項；MULTI 仍可保留兩項。沒有新增 catalog policy、第二 pricing／order engine、狀態或固定輪詢。

本差異只涉及 Customer UI／donor／兩個 Customer projection seam。Keeta 原 runtime、token refresh、Store Kernel authority、DB、Builder、OTA 及部署設定沒有被另建或修改。

## 功能驗證與可重跑資料

- 作者最終來源：34 個 Node functional checks、原 reviewer 九例、5 個 Chrome cases、V2 build（含 `tsc -b`）、V3 typecheck／build PASS。
- Parent 回傳 W2 獨立 final combined QA：`b4ae57a8` **ACCEPT**；重跑 34 checks、unchanged 九例、3 Chrome cases、V2／V3 types，完整 identity／price／reload PASS。這是 exact-source 功能驗收，不是 deployed runtime admission。
- Mobile 390×844／desktop 1280×900 實際 source projector → consumer → child UI → saved cart → 兩個 history projectors → 既有 reorder helper → reload，皆保留 MAIN NORMAL、ADDON ALT、optional `[]`：5175 × 2 = **HK$103.50**，zero reorder issues／zero POSTs。
- Main SINGLE/max2 regression：A 後選 B，只有 B；MULTI 保留兩個 extras，Add 存入 **HK$54.75**。
- 原九例：donor edit／reorder unit = 3440，zero issues。原 harness bytes 未改；其輸出的 SHA 字串硬編碼為舊 `ce790390`，必須以實際 checkout Git SHA 作執行身份。

詳見 [中文 QA／重跑指令](CUSTOMER_QA_2026-10-06.md)。[customer-qa](customer-qa) 包含合成 fixture 測試及截圖；原本放在個人工作目錄的路徑已在新副本中改為 repo-relative。原九例 harness 維持 byte-identical，重跑佈局見 QA 文件。沒有上載私人筆記、工具 trace、原始 assistant 對話、credentials 或 source bundle。

## 未完成／接手界線

- **正式 Store Kernel intake／admission 與 deployed runtime 未由上述本機 fixture 證實。** 此次沒有 live order、付款、實體打印或 OTA。下一 worker 應沿現有官方 intake／單一 Store Kernel 驗證，不另建 writer／pricing engine。
- 既有 V3 Jar 尚無 reorder button 或 line-edit route；journey 在這個邊界直接調用實際 donor reorder helper，再將結果放回原 durable workspace 後 reload。不能將此結果說成 V3 reorder UI 已完成。
- 既有 Jar summary 未顯示 nested child option names，但 grouped records 已保留。
- V3 build 原有 `hero-background-main.png` runtime-resolution warning 仍在。離線 fixture 刻意阻擋既有外部 header artwork；不能將 blocked artwork 當新功能 regression。
- 已知外部 **`Workers Builds: mfk-owner`** 可能在 branch push／PR 時自動執行或失敗；Owner 本次明確要求 GitHub push，故僅觀察回報。GitHub source checks／本機 tests 不等於 deployment，不改 hosting 来消除 check，也不為本 PR 發起 manual release。
- 正式 release 仍由 Owner／單一 release owner 決定。本 Draft PR 只供接手、檢視與保留成果；不可自行 merge／deploy。

原本所有本機 commits、bundle、manifest 已保留；GitHub 上的 commit history 是此交接的程式來源，毋須把 bundle 再上傳其他服務。
