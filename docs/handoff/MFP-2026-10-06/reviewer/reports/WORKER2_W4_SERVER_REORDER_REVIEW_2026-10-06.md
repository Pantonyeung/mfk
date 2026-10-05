> Historical exact-source functional review, sanitized for repository handoff. Counts belong to the stated source SHA. Original local commands are historical; use ../RUNNING.md for portable commands. See ../README.md for the current combined verdict and remaining gaps.

# Worker 2：W4 SERVER reorder 修復獨立審查

結論：**限定 ACCEPT**，只接受既有兩個 Admin server history/reorder projector 保留已捕捉 grouped optionSelections 的修復。沒有發現此三檔增量的功能阻塞。**整體受影響 Customer 回歸仍 REJECT，W3 client 三個未通過 assertions 尚未修復；W5 child editor／正式 admission 亦不在本接受範圍。**

## 精確來源及改動

- Repository：Pantonyeung/mfk。
- Candidate：`c2ac2a82c911df7b3a4d604d600195d9efd75e29`。
- 唯一 parent/base：PR668 `ce790390d7683180792f88f77fad2bc96e28b2d1`。
- 本輪來源 main 基線：`4ebc70dcc1f1bb74647440e5658d364611fe2c2e`；本修復是 PR668 之上的本機 commit，沒有 PR／push／部署。
- Reviewer 自己 fetch bundle、建立 detached checkout：`<original-isolated-review-path>`，實際 HEAD／sole parent 與以上相同。
- Root AGENTS 已新讀；只有 root AGENTS。產品 tracked tree clean，只有 reviewer 安裝的 untracked v2admin/node_modules；沒有 reviewer 產品碼修改。
- 相對 parent 精確 3 檔，+74/-6：`v2admin/worker.ts`、`v3admin/worker.ts`、`v2admin/src/customer-reorder-option-projection.test.ts`。

兩個 Worker diff 只有現有純 copier import 和 customerReorderIntentProjection 的 grouped field 保留。customerPublicSnapshot 無 hunk；`git diff --exit-code parent HEAD -- contracts v2customer v3customer v2admin/customer-runtime.ts v3admin/customer-runtime.ts` exit0。沒有 contract/parser、admission/writer、UI 或其他 runtime 更改。`git diff --check` exit0。

## 獨立執行

Exact checkout 的 v2admin：

```text
node node_modules/vitest/vitest.mjs run src/customer-reorder-option-projection.test.ts src/customer-ui8-history-projection.test.ts src/customer-ui7-pickup-projection.test.ts src/customer-ui6-projection.test.ts --pool=threads --maxWorkers=1 --no-file-parallelism
```

實際結果（Vitest4.1.10，exit0）：

```text
Test Files  4 passed (4)
Tests       34 passed (34)
Start at    02:10:09
Duration    1.96s
```

其中新 regression 檔的 3 個 cases × 2 個真正 Worker exports = **6 新 executable cases**；另外三個既有檔合共 **28 existing cases**。沒有把作者 source assertions 或 build claim 算成獨立執行證據。

Reviewer 再直接 import candidate 的兩個**完整 Worker module**，使用另設合成歷史訂單執行 alias／snapshot 情境：

```text
# task-2 cwd
node review/customer/worker2-server-reorder-functional.mjs
```

獨立結果：**2 PASS / 0 FAIL，exit0**，與前面的 34 項分開報告：

```text
PASS v2admin actual complete Worker projection deep-copies/freezes grouped history without aliasing or repricing
PASS v3admin actual complete Worker projection deep-copies/freezes grouped history without aliasing or repricing
{"sha":"c2ac2a82c911df7b3a4d604d600195d9efd75e29","passed":2,"failed":0}
```

重現檔：`review/customer/worker2-server-reorder-functional.mjs`；保存輸出：`review/customer/worker2-server-reorder-functional.log`。沒有 VM 抽取函式、替身 projector、transport／live handler 呼叫。只匯入 module 並呼叫 mapCustomerOrderProjection，沒有建立 Store、執行 fetch、交易或部署。

## 已驗證的結果

- Ordinary top-level MULTI optionIds 順序與選擇、per-set empty arrays 均保留；top-level `optionSelections:[]` 仍為 present empty。
- MAIN/ADDON 同商品、同 group/choice/local band ID 仍為不同完整 tuple；同 ADDON 的不同 subPoolId 也沒有混合。各子項 SIZE A／B 和 MILK[] 獨立保留。
- PRODUCT／LABEL／NONE captured choice labels、product/combo 名稱、flat option labels、variation、quantity、note 保留；缺少 friendly nested option names 的歷史記錄沒有從目前餐牌補造。
- Legacy top-level 及 child optionSelections absent 仍 absent，與 present empty arrays 保持不同。
- Projected intent 的 nested grouped arrays 複製並 freeze，沒有與儲存來源共用 optionIds reference。投影後修改原始 MULTI 順序、子項選擇／空 set 及原始 price facts，已投影的 intent／歷史 labels／price facts 均保持原值。
- 儲存歷史 unit3210、qty2 → captured line/amount HK$64.20。Reorder intent 保持 price-free，不把 stored combo publishedBasePriceMinor／child adjustment 塞回 intent，也沒有從現時 catalog 重新計歷史金額。
- 同一份既有 contract copier 為只读 projection 工具；兩個 Worker 的新 diff 沒有建立 pricing、order、database、writer 或其他 authority。

## 剩餘邊界與統籌狀態

- W3 的 V2 App／product-sheet／client reorder 尚待修復。它們與 SERVER projector 缺口分開；本增量的 v2customer source 相對 PR668 沒有改動。
- 原 PR668 reviewer harness／log 完全未改、未重跑；原保存結果仍是 **6 PASS／3 FAIL**。不要把該結果當成新 W4 candidate 的重跑結果，也不要因 server projector 通過就把 client failures 勾掉。
- W5 V3 child option editor 仍待 exact candidate 及獨立 browser 驗證；新 UI 並非本 increment。
- Customer public formal Store Kernel admission／完整 end-to-end 尚未接；沒有正式 order/history/host quote 或部署驗收。
- 此修復依賴 parent PR668 的 grouped copier。只 cherry-pick Worker 變更到較舊 contract 不足以保證本結果。
- 本機 candidate 沒有 CI readback；未独立重复作者 typecheck/build/Worker bundle，亦沒有稱 CI fully green。PR668 external mfk-owner build failure 的原因仍 UNKNOWN。
