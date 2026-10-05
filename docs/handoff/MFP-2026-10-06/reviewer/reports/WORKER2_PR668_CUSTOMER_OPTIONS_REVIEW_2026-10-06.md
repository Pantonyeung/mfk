> Historical exact-source functional review, sanitized for repository handoff. Counts belong to the stated source SHA. Original local commands are historical; use ../RUNNING.md for portable commands. See ../README.md for the current combined verdict and remaining gaps.

# Worker 2：PR668 獨立功能審查

最新範圍判定：**整體受影響 Customer 回歸 REJECT，待 donor callers/restoration 修復並重測**。目前 V3 新建餐點 → Customer DTO/parser → 本機購物車保存/重載 → published quote/repair 為 **限定 PASS**，沒有在這個已接入的範圍重現阻塞錯誤。原先的「限定 ACCEPT」由本段更新；不能把該局部結果寫成整體回歸接受、完整套餐 UI、再訂購、正式 host 接通或部署驗收。

V2 UI 是參考來源，目前 V3 未引用 V2 App/product-sheet 或 buildCurrentReorderCart。因此下面 donor 入口問題是實際函式重現的復用缺口，並非聲稱目前 V3 畫面已觸發它們。統籌者已確認 donor callers/restoration 屬於核准功能修復範圍並指派 W3；三個未通過 assertions 仍阻止整體受影響回歸接受，不需要新的 Owner 產品決定。

## 精確基線與範圍

- Repository：Pantonyeung/mfk；PR：https://github.com/Pantonyeung/mfk/pull/668。
- Candidate：`ce790390d7683180792f88f77fad2bc96e28b2d1`。
- 精確 parent/base（PR665）：`b17d874ee0d4dafa6515c582594cae917ec38aa5`。
- 本輪來源 main 基線：`4ebc70dcc1f1bb74647440e5658d364611fe2c2e`。
- detached reviewer checkout：`<original-isolated-review-path>`。
- 新鮮 PR readback 仍為上述 head/base、OPEN、Draft、mergeable，10 files / +260 / -19。PR 已附到本 task。
- Root AGENTS、COMMANDER_CURRENT、HANDOFF_CURRENT、change control 已讀。沒有改產品碼、commit/push、merge、deploy、OTA、正式交易、憑證設定或安全專用測試。Review checkout tracked status clean；diff check exit 0。

Candidate 十個改動檔案：

1. `contracts/customer-cloud-v1.ts`
2. `v2admin/worker.ts`
3. `v2customer/src/local-quote.ts`
4. `v2customer/src/product-types.ts`
5. `v2customer/src/selection.ts`
6. `v3admin/worker.ts`
7. `v3customer/src/customer-model.ts`
8. `v3customer/src/ordering-screens.tsx`
9. `v3customer/test/customer-connection.checks.mjs`
10. `v3customer/test/customer-option-contract.checks.mjs`

獨立 diff 確認兩個 Admin worker 的改動只有 customerPublicSnapshot 的 defaults、selection 和 max=0 投影。V3 UI 改動是 options 的 configured-default initializer/import；沒有子項 option editor。

## 已執行的最小驗證

在 exact checkout 的 v3customer：

```powershell
node --test --test-isolation=none test/customer-option-contract.checks.mjs test/customer-connection.checks.mjs
npm.cmd run typecheck
$env:PLAYWRIGHT_CHANNEL='chrome'
$env:PLAYWRIGHT_PORT='4322'
npm.cmd run test:visual -- --grep 'published consumer|unbound consumer'
```

- **18 executable checks PASS**：作者新增的 9 個 contract/producer cases 與既有 9 個 connection cases，這次由 reviewer 在 exact SHA 執行。
- **Typecheck PASS**。
- **2 Chrome consumer flows PASS**：mocked provider 的單次提交、reload、原 ID readback、canonical receipt/list/detail，以及未接服務的 unavailable/retry。外部請求被測試攔截；沒有 live order/payment。此 browser 結果不包含子項選項編輯。
- 未獨立重跑作者 build 或 31 個 source assertions；沒有把 source assertions 計入 runtime proof。

Reviewer 另寫了產品碼之外的實際函式測試：

```powershell
# 在 task-2
node review/customer/worker2-pr668-functional.mjs
# 6 PASS / 3 FAIL；故意保留未通過的 donor 復用 assertions，exit 1。
```

檔案 `review/customer/worker2-pr668-functional.mjs` 與 transcript `review/customer/worker2-pr668-functional.log`。這個 harness 執行 candidate 的真正兩個 Admin projection 函式，JSON roundtrip 後呼叫真正的 publishedCartLine、DTO/parser、workspace reader/writer、selection/quote/repair 和 buildCurrentReorderCart。沒有 handler/store/network/正式 quote 或 writer。V2 edit case 執行與既有 App/product-sheet 相同的 restore→selection→price 函式鏈，並非宣稱已在 V2 browser 點擊。

6 個通過條件：

- 兩個實際 Admin producers 保留每產品 defaults；普通商品 required/default 與價格正確。
- per-set `optionIds:[]` 明確清空；whole-child `optionSelections:[]` 代表各 set omitted，套 configured defaults；required empty 阻止建立，ordinary max=0 / SINGLE maximum 有效。
- 同商品、同 local group/band/choice ID，在 MAIN/ADDON 仍保留不同完整 tuple 及獨立選項；主項 A、附項 B、兩個 MILK 明確清空。
- DTO/parser、本機 durable cart/reload 與 frozen reorder intent copy 保留 nested options、空陣列與 submission/idempotency IDs。
- 後續改 defaults 不改已保存選擇/清空、不改 quote，不產生 repair。
- 舊 addon-only、flat option payload 仍保留 absent grouped fields；既有 client reorder 價格不變。

Reviewer fixture 的新 V3 正確金額：combo base 3000 + main band/choice 20+30 + main option A100 + addon band/choice 40+50 + addon option B200 = **3440 minor / HK$34.40**，quantity 2 = **6880 / HK$68.80**。普通 child 9000 base 沒有混入；主項選項沒有重複加價。普通商品 defaults A100 + M70，base9000 → 9170；quantity2 →18340。

## 可重現的 donor 復用缺口

### 1. 已保存 grouped combo 在 V2 編輯入口重複計主項選項價

位置：`v2customer/src/App.tsx:355` restore；`:375` 建 combo；`:379` 的 customerComboPublishedUnitMinor 呼叫。相同問題在 `v2customer/src/components/product-sheet-ui3.tsx:91` 的顯示價格。

新 combo nested main 已含 A100。既有兩個呼叫沒有傳新第三參數 mainPoolId，仍把 flat ordinary main option A100 再加一次。真正 helper 執行得到 **3540**，正確是 **3440**。目前 V3 customer-model 正確傳 mainPoolId，所以目前 V3 新建單沒有這個重複計價。

若復用此 V2 編輯鏈，最低修正選擇是處理 nested-main pricing 的呼叫語意及主項選擇來源；不能只靠 source regex tests 或把額外加價容忍成新預期。

### 2. buildCurrentReorderCart 丟 grouped child 選擇/明確清空，並重複計價

位置：`v2customer/src/reorder.ts:96`–102 map 只保留 pool/group/subPool/choice，丟掉 productId/optionSelections；`:107` 重建；`:116` 價格呼叫亦沒有 mainPoolId。

用真正 customerReorderIntentFromCart 保存的新 V3 line 作輸入，真正 buildCurrentReorderCart 把原本 MAIN A / ADDON B、兩個 MILK[] 變成 MAIN A+M / ADDON A+M。仍是同一 menu revision，unit 從正確 **3440** 變成 **3580**，並產生 1 個假的歷史價格變動 attention。這是 **client helper** 資料丟失，與已知 **server reorder projection** 問題分開。

已確認修正方向：保留完整 nested records 的 restore、保留 top-level grouped ordinary intent、調整 nested-main price 呼叫，再對新的 exact SHA 執行本 reviewer repro。W3 已獲指派處理此 client packet；沒有在本審查擅自修改其檔案。

## 剩餘整合邊界與證據

- 公開 Customer → 正式 Store Kernel admission 未接；沒有正式 order freeze / history / host quote 的全链路驗證。既有 connection case 證明 canonical provider 金額不被之後 menu 重算；local DTO freeze 不等於 host order 已接受。
- server customerReorderIntentProjection 仍丟 grouped fields，已知獨立 owner packet。
- child-option editing UI 尚未加入；required child 沒有足夠 defaults 時只會 incomplete。上面的 scripted 子項 B 不是目前使用者已能選 B 的證明。
- 舊 DRINK optional policy 未改，正式 host 對齊待整合驗證。
- Fresh GitHub workflow readback 的 7 個 PR runs 為 SUCCESS；v3customer-ci run `37350372490`。作者報告的 external `Workers Builds: mfk-owner` check `111899133937` 為 FAILURE，無 compiler diagnostics/root cause。GitHub PR description 仍記錄此失敗；不能称 fully CI green。本 reviewer 未部署或修改 build/settings。
- 新 child UI 或 server projector 修正需要新的 exact SHA；本結論不能移植到未測的新 candidate 或組合 release。

本次兩張 Chrome 本機 evidence（LOCAL FUNCTIONAL TEST / NOT DEPLOYED）：

- `audit/pr668/customer-consumer-readback.png`，83041 bytes，SHA256 `add51084911311d6e4caace36b013bffcbbfedc6f07cc0578f54d293d881e143`。
- `audit/pr668/customer-consumer-unavailable.png`，153218 bytes，SHA256 `50ab8ab71191e3c0c0e252685f8f19e757e8efd0083928cc781e848566f26ace`。
- `audit/pr668/evidence.json`；兩張均已看過。既有 PR665 screenshot 路徑已從先前交付 ZIP 恢復原 bytes，未把本次新 run 冒充舊證據。

## 統籌確認後的狀態追加

Parent 隨後確認已收到直接 finding，且明確指派 W3 修復 V2 App/product-sheet/client reorder、W4 修復 SERVER reorder projection、W5 加入 V3 child editor。以上均待新 candidate，不在本次文件更新宣稱完成。

本 report 與最終 saved log 的獨立重現計數為 **6 PASS／3 FAIL**。較早訊息的 5 PASS／3 FAIL 是加入第六個 legacy 相容案例之前；以 `review/customer/worker2-pr668-functional.log` 最後一行 `{"sha":"ce790390d7683180792f88f77fad2bc96e28b2d1","passed":6,"failed":3}` 為準，命令是 `node review/customer/worker2-pr668-functional.mjs`，exit 1。不混加其他 suites。
