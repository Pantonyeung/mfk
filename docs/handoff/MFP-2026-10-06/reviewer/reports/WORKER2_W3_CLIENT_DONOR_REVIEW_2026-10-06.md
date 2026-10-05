> Historical exact-source functional review, sanitized for repository handoff. Counts belong to the stated source SHA. Original local commands are historical; use ../RUNNING.md for portable commands. See ../README.md for the current combined verdict and remaining gaps.

# Worker 2：W3 Customer client donor 修復獨立審查

结論：**限定 ACCEPT**。精確候選 `b15644c922194c2f0284ad251d804ede71e8a763` 修復原 PR668 的三個 client donor failing assertions；原樣的 reviewer 重現已獨立得到 **9 PASS／0 FAIL**。這是此 client packet 接受，並非 W3＋W4＋W5 組合 release、完整 child editor、正式 host admission 或部署接受。

## 精確來源與範圍

- Repository：Pantonyeung/mfk。
- Candidate：`b15644c922194c2f0284ad251d804ede71e8a763`。
- 唯一 parent：PR668 `ce790390d7683180792f88f77fad2bc96e28b2d1`。
- 本輪來源 main 基線：`4ebc70dcc1f1bb74647440e5658d364611fe2c2e`。
- 供應 patch 已確認存在並讀 bytes：23916 bytes，SHA256 `b91fb39aee50c51f210454af65fed22de58598e226d6912c044b4ba755b5d36e`。
- Author checkout 的 actual HEAD 與指定 SHA 相同。Reviewer 直接從該本機 Git repository fetch 精確 commit，另建 detached checkout：`<original-isolated-review-path>`。沒有只套 patch 後冒稱 author commit SHA。
- 新讀 root AGENTS；唯一 AGENTS 是 root。实际 commit 的 sole parent、diff、HEAD 與指定值一致。最後 git status clean、diff whitespace check exit0。Reviewer 沒有改產品碼。
- 相對 parent 精確 5 檔，+234/-19：
  1. `v2customer/src/App.tsx`
  2. `v2customer/src/components/product-sheet-ui3.tsx`
  3. `v2customer/src/reorder.ts`
  4. `v2customer/src/selection.ts`
  5. `v2customer/test/customer-donor-options.test.mjs`

`git diff --exit-code parent HEAD -- contracts v2admin v3admin v3customer` exit0：server projector／contract／V3 UI 沒有改動；沒有新 pricing/order/database/writer authority 或固定 business polling。

## 原樣重現與精確綁定

原 `review/customer/worker2-pr668-functional.mjs` 及原 failing log 均保持原 bytes：

- Harness SHA256：`4ccae8e745c41fe99da0972e735a337bbc68933b148b559670fc2254c1768c36`。
- 原 baseline log SHA256：`84d0e4a4f94971b70e6be4afe3a4b2438df44c74b2286c5c4e352e1524c4ec36`，保存的是 PR668 的 6 PASS／3 FAIL，沒有覆寫。

Reviewer 把 harness byte-identical 複本放在 `review-client-acceptance/review/customer/`；它原本的相對 URL 會直接解析到上面的 exact W3 detached checkout，不需要改程式或 junction。執行前後 Git readback 均為 b15644c9，且兩份 script bytes/hash 相同。

```powershell
# task-2 cwd
git -C review-client-acceptance/review-customer-options rev-parse HEAD
node review-client-acceptance/review/customer/worker2-pr668-functional.mjs
```

實際結果（exit0）：

```text
b15644c922194c2f0284ad251d804ede71e8a763
V2_EDIT expected=3440 actual=3440
REORDER_PRICE expected=3440 actual=3440 issues=0
{"sha":"ce790390d7683180792f88f77fad2bc96e28b2d1","passed":9,"failed":0}
```

最後 JSON 的 SHA 字串是未改 harness 內硬編碼的舊 PR668 baseline label；它不是本次被測 source identity。本次實際來源以 Git readback b15644c9 和上述檔案綁定為準。保存的新 log：`review/customer/worker2-w3-unchanged-repro.log`，1249 bytes，SHA256 `e294b1a3e387f2d579e56a69e758f84c03303958415dc8e1274ae0c853a4bfae`。

三個原 failures 已消除：V2 restored edit 不再加主項 A100 第二次；client reorder 保留 MAIN A／ADDON B 及兩個 MILK[]；同一餐牌 unit 3440、quantity2 total6880，沒有假的價格变動 issue。其他原本六個通過条件也仍通過，含实际兩個 Admin producers、required/default/max、完整身份、DTO／本機重載、改 defaults 後的保存選擇，以及 legacy addon-only 相容。

## 最小受影響檢查

Exact W3 checkout 的 v2customer：

```text
node --test --test-isolation=none --test-reporter=tap test/customer-donor-options.test.mjs
node node_modules/typescript/bin/tsc -b --pretty false
```

**10 executable donor cases PASS／0 FAIL**、V2 TypeScript exit0。案例驗證主項改選更新 nested main、addon 選擇保持獨立、全 tuple／清空／改 defaults、ordinary grouped reorder、移除 stale flat display、whole-child[] 預設語意、配置不可用後的 repair、真正 published price change 仍有確認提示、legacy fields／price，以及實際 ProductSheet JSX rendered subtotal。

ProductSheet 是真正 component 的 static React render，原保存選擇 quantity2 顯示 HK$68.80；主項改 B 後 HK$70.80；legacy addon-only HK$63.80。此證據不是 mounted browser click／App callback 的完整使用者流程。

Exact W3 checkout 的 v3customer：

```text
node --test --test-isolation=none test/customer-option-contract.checks.mjs test/customer-connection.checks.mjs
npm.cmd run typecheck
```

**18 executable contract/connection cases PASS／0 FAIL**，V3 TypeScript exit0。共用 selection 修改沒有破壞目前 V3 new-cart／DTO／保存／canonical receipt 情境。這 18 項、上面的 10 項與原樣 9 個 reviewer cases 分開報告，不混成單一總數。

依最小驗證範圍沒有獨立重跑作者 V2／V3 build 或 Chrome 流程；沒有把作者 build claim 當成 reviewer 執行。沒有 security-only tests、live API／business transactions、push／merge／deploy／OTA。

## 整合狀態

- 原 PR668 的 overall affected-consumer REJECT 是歷史基線結果，原 failing log 保留；W3 client 三個 failures 在此新 exact candidate 已通過並接受。
- W4 SERVER 修復 `c2ac2a82c911df7b3a4d604d600195d9efd75e29` 已另行限定接受。W3 與 W4 目前是共同 parent ce790390 的兩個不同 local commits；沒有將它們當成同一 SHA 已測的組合。
- W5 child-option editor 尚待候選與獨立 browser 驗證；formal Customer → Store Kernel admission／完整 frozen order/history/host quote 仍未接通。
- 尚無組合 release／部署 identity 或此 local candidate 的 CI readback；external mfk-owner build 原因仍 UNKNOWN，不能稱全系統接通或 CI all green。
