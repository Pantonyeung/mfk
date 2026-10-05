> Historical exact-source functional review, sanitized for repository handoff. Counts belong to the stated source SHA. Original local commands are historical; use ../RUNNING.md for portable commands. See ../README.md for the current combined verdict and remaining gaps.

# Worker 2：組合 Customer 候選獨立 QA

結論：**限定 combined source ACCEPT**，exact candidate `b4ae57a86d187bd58427ef6d09e487464da316b5`。原 client 三個 failures 在組合 source 仍為通過，child editor 和最後 main SINGLE/max2 控制已在 Chrome 實際操作通過；未重現本次宣告功能的阻塞錯誤。這不是正式 host admission、Jar 編輯／再訂購 UI、已部署版本或全系統 CI 接受。

## 精確身份

- Repository：Pantonyeung/mfk。
- Final：`b4ae57a86d187bd58427ef6d09e487464da316b5`。
- Immediate parent：`9f39d794e3a57b6f58bec7daf8cb8b96ce5b6a8c`。
- 組合 source base：PR668 `ce790390d7683180792f88f77fad2bc96e28b2d1`；main baseline `4ebc70dcc1f1bb74647440e5658d364611fe2c2e`。
- 來源 UI：`7ced1bb050681119668e5e868dca168abbd34551`，保留 exact ancestor。
- W3 `b15644c922194c2f0284ad251d804ede71e8a763` → integration `60012fa88c5783ea857962b7a764b903fb85e306`。
- W4 `c2ac2a82c911df7b3a4d604d600195d9efd75e29` → integration `9f39d794e3a57b6f58bec7daf8cb8b96ce5b6a8c`。
- 最後增量只改 v3customer/src/ordering-screens.tsx 與 v3customer/test/customer-child-options.spec.ts：main SINGLE 依既有 selection type 替換選擇，MULTI 保持原選擇規則；沒有 catalog policy 改動。

Reviewer detached checkout：`<original-isolated-review-path>`。實際 HEAD／四層 ancestry 與 verified commit ancestry 相同，root AGENTS 新讀。相對 PR668 共12檔、+583/-31。Diff 比對確認 W3 五檔與原 b15644c9 byte-identical，W4 三檔與原 c2ac2a82 byte-identical；UI packet 至9f39d794沒有重寫。Whitespace check PASS；browser 前 tracked status clean，沒有 reviewer 產品碼變更。

12個候選改動檔：v2admin/src/customer-reorder-option-projection.test.ts、v2admin/worker.ts、v2customer/src/App.tsx、v2customer/src/components/product-sheet-ui3.tsx、v2customer/src/reorder.ts、v2customer/src/selection.ts、v2customer/test/customer-donor-options.test.mjs、v3admin/worker.ts、v3customer/src/customer-child-options.ts、v3customer/src/ordering-screens.tsx、v3customer/test/customer-child-options.checks.mjs、v3customer/test/customer-child-options.spec.ts。

## 獨立執行，分開計數

1. **34 Node executable cases PASS／0 FAIL**，exact checkout v3customer：

```text
node --test --test-isolation=none test/customer-child-options.checks.mjs test/customer-option-contract.checks.mjs test/customer-connection.checks.mjs ../v2customer/test/customer-donor-options.test.mjs
```

2. **原樣9 cases PASS／0 FAIL**，task-2：

```text
git -C review-combined-acceptance/review-customer-options rev-parse HEAD
node review-combined-acceptance/review/customer/worker2-pr668-functional.mjs
```

Git 返回 b4ae57a8；byte-identical script SHA256 仍為 `4ccae8e745c41fe99da0972e735a337bbc68933b148b559670fc2254c1768c36`。原 baseline failing log SHA256 仍為 `84d0e4a4f94971b70e6be4afe3a4b2438df44c74b2286c5c4e352e1524c4ec36`，沒有覆寫。新結果 edit/reorder unit3440、issues0，最後9/0。Script 的 ce790390 SHA label 是原硬編碼，實際來源以本次 Git readback 為準。新 log `review/customer/worker2-combined-unchanged-repro.log` 已寫成功，1249 bytes／SHA256 `e294b1a3e387f2d579e56a69e758f84c03303958415dc8e1274ae0c853a4bfae`。

3. V2 `node node_modules/typescript/bin/tsc -b --pretty false`、V3 `npm.cmd run typecheck` **均 exit0**。

4. **3 Chrome cases PASS，30.4s，exit0**：mobile actual-producer journey、desktop同一journey、main SINGLE/max2與MULTI regression。Exact checkout v3customer：

```text
node node_modules/@playwright/test/cli.js test --config <original-isolated-review-path> --grep 'actual producer|main SINGLE' --reporter=line
```

Browser fixtures 位於產品 checkout 之外的 `review-combined-acceptance/browser/`。Journey 沿用供應的 mobile/desktop 操作 assertions，獨立綁到 reviewer exact source。額外執行真正 Customer order-intent parser，歷史投影使用兩個完整 Worker modules 的 actual mapCustomerOrderProjection，helper回填使用 browser 中真正 readCustomerLocalWorkspace／writeCustomerLocalWorkspace，而非替身 projector／手造reorder結果。

## 已通過的資料鏈與行為

Actual V2/V3 customerPublicSnapshot source → JSON published facts → V3 child UI → 真正 durable saved line → pending/intent DTO parser → 兩個 actual server history exports → actual buildCurrentReorderCart（改defaults後）→ 真正 workspace writer → V3 Jar reload。

Mobile390×844與desktop1280×900均操作 MAIN NORMAL／ADDON ALT。相同 productId、groupId、subPoolId、choiceId 在不同pool仍獨立；child MULTI 達max2後不能增加第三項，Clear保存per-set[]，required Clear阻止Add，重新選擇後恢復。quantity2，unit5175 → **10350／HK$103.50**；child ordinary base10000没有被加入，也没有主項選項重複計價。

Server captured history amount/unit labels保持10350／5175；改 configured defaults 不替換保存的NORMAL／ALT及optional[]；donor reorder amount5175、quantity2、issues0；回填及reload仍顯示103.50。兩個journey各要求0 HTTP POST、沒有page errors／overlay／水平overflow；唯一外部header artwork依fixture故意blocked。

Main SINGLE/max2 regression實際選擇ALT後NORMAL取消，addon仍NORMAL；main MULTI兩項保留，第三項未加入，Add保存預期54.75 line。這不是更改發布max/min或選項加價政策。

## 明確限制

- Jar沒有line edit／reorder入口；server→donor處是本機function boundary proof，後續回填用真正workspace writer。不能聲稱使用者已從Jar按再訂購或編輯。
- Jar仍未顯示nested child option names，grouped data保存／reload已驗。
- Public formal Store Kernel admission仍unbound；沒有正式交易、host quote、正式frozen order/history或部署端點驗證。
- 未獨立重跑作者build、另外兩個intake Chrome cases或W4的34個server suite；前述Node34含9個connection regressions，browser3為此次最小UI組合驗證。沒有把source assertions或作者build claims算成獨立執行。
- 此local candidate沒有新的CI readback；原external mfk-owner build failure根因仍UNKNOWN，不稱CI all green。

## 最後讀回的證據

以下路徑以task-2為root，均為LOCAL FUNCTIONAL TEST／NOT DEPLOYED：

| 檔案 | Bytes | SHA256 |
| --- | ---: | --- |
| `review-combined-acceptance/browser/worker2-combined-mobile.png` | 98532 | `2a988caffe3034046fc31d2e04f70fa3e29f64db42e935ae38a149f30490f681` |
| `review-combined-acceptance/browser/worker2-combined-mobile-reorder-jar.png` | 135690 | `f9fe816a99aa5ea7f0d921207aac059660f64ceb62ebfb6bafd3c711c04c3d0b` |
| `review-combined-acceptance/browser/worker2-combined-desktop.png` | 154697 | `1f274725876994a7eba705f25caa265af1ed96687af1e217e855895375e255a6` |
| `review-combined-acceptance/browser/worker2-combined-desktop-reorder-jar.png` | 198965 | `5e4ad3029a4d4b699c02873c945754e91c81b5d8421a58fd5410fb623197eaed` |
| `review-combined-acceptance/browser/worker2-combined-mobile-journey.json` | 12044 | `41fb40713b24dcf5d906d11fc50b6cdb231f3ede697a0daa529f4efc98758bf4` |
| `review-combined-acceptance/browser/worker2-combined-desktop-journey.json` | 12046 | `4e21eb7b05438bac996a7c6287e9a6012b0c53d82d2c17c5154e62c86d9a86f3` |

兩份JSON均確認MAIN/NORMAL與ADDON/ALT、各optional[]；兩個actual server history amount皆HK$103.50，donor unit5175、quantity2、issues0，HTTP POST0、pageErrors[]。Screenshots顯示既有child控件及Jar金額／quantity；Jar summary目前只顯示flat/main及choice labels，沒有nested child option names，仍為上面明確的產品缺口。
