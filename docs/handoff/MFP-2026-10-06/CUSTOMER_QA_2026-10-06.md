# Customer exact-source QA｜b4ae57a8

產品來源：`b4ae57a86d187bd58427ef6d09e487464da316b5`。W2 final combined QA **ACCEPT** 已由 Parent 回傳；新增本目錄交接文件不改該產品來源。所有重跑均使用合成資料，沒有 live order／payment／deployed admission。

| 驗證 | 作者重跑 | 獨立 W2 回傳 |
|---|---|---|
| Customer Node functional checks | 34/34 PASS | 34/34 PASS |
| 原 reviewer 九例 | 9/9 PASS | 9/9 PASS |
| Chrome | 5/5 PASS：main-control 1、mobile/desktop journey 2、intake/readback 2 | 3 cases PASS |
| V2 Customer | build 含 `tsc -b` PASS；沒有獨立 `typecheck` script | types PASS |
| V3 Customer | `typecheck`／build PASS | types／identity PASS |
| Combined data | 完整 main/addon identity、explicit empty、unit 5175、qty 2、HK$103.50、reload PASS | identity／HK$103.50／reload PASS |

作者的 5 個 Chrome case 與 W2 的 3 個 case 不相加宣稱 8 個不同案例。獨立結果以 Parent 回傳的 exact SHA 及原檢查範圍為準，不聲稱 GitHub 已有正式 review submission。

## 一般功能重跑

先在 repo root 核對 `git rev-parse HEAD`／`git log ce790390..HEAD`，確認 `b4ae57a8` 在 ancestry。安裝 repo 現有 lockfile 宣告的 Customer dependencies；沒有新增 runtime dependency。

在 `v3customer`：

```powershell
node --test test/customer-child-options.checks.mjs test/customer-option-contract.checks.mjs test/customer-connection.checks.mjs ../v2customer/test/customer-donor-options.test.mjs
$env:PLAYWRIGHT_CHANNEL='chrome'
npx playwright test test/customer-child-options.spec.ts --grep 'main SINGLE'
npx playwright test test/visual-home.spec.ts --grep 'published consumer|unbound consumer'
npm run typecheck
npm run build
```

在 `v2customer`：

```powershell
npm run build
```

測試的現有 intake port 是 synthetic mock；原 assertions 檢查只有一個 submission identity、timeout／reload 後不重 POST、readback 使用原 identity，未連正式 host。前述 repo 既有 browser tests 會寫各自原 screenshot 路徑，請在獨立 checkout 重跑。

## 完整 producer／child／history／reorder／reload journey

交接 fixture 僅改 repo-relative import／source／artifact output 路徑，保留已通過的合成資料和 assertions。它使用實際 V2／V3 Admin projector source、既有 DTO／donor reorder helper，以及實際 V3 browser consumer；不啟動 Admin handler、不連正式 DB／Store Kernel。Playwright 只放行 `127.0.0.1`，沒有 writer，assert zero POSTs。

在 `v3customer`：

```powershell
npx playwright test --config ../docs/handoff/MFP-2026-10-06/customer-qa/customer-integration.playwright.config.mjs --grep 'actual producer to child UI'
npx playwright test --config ../docs/handoff/MFP-2026-10-06/customer-qa/customer-integration.playwright.config.mjs --grep 'published consumer|unbound consumer'
```

產物寫入系統 temp 的 `mfp-customer-combined-qa-b4ae57a8`，不覆蓋本目錄已保存的作者截圖。可用 Playwright `--output` 指定自己獨立 artifact 目錄。實際 TS source 由單獨 Node process 與 reviewer 相同的 resolve hook 載入；此 adapter 是 functional fixture，不是新的 business provider／engine。

上載前已在新 repo-relative 路徑重跑上述四個 fixture cases，**4/4 PASS**；產品程式與 `b4ae57a8` 無差異，原保存截圖 SHA256 未變。這四例是前述 journey／intake 的重跑，不能相加為新功能案例。

## Byte-identical 原九例

`customer-qa/worker2-pr668-functional.mjs` 的 SHA256 必須是：

`4ccae8e745c41fe99da0972e735a337bbc68933b148b559670fc2254c1768c36`

此原 harness 相對載入 `../../review-customer-options/`，所以不要修改它的來源／assertions。以下只建立獨立 temp checkout 與原 reviewer 目錄佈局；使用尚未存在的目錄，已有目錄先查來源並保留。

在 repo root：

```powershell
$qaRoot=Join-Path $env:TEMP ('mfp-customer-nine-'+[guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path (Join-Path $qaRoot 'review/customer') -Force | Out-Null
git worktree add --detach (Join-Path $qaRoot 'review-customer-options') b4ae57a86d187bd58427ef6d09e487464da316b5
Copy-Item -LiteralPath 'docs/handoff/MFP-2026-10-06/customer-qa/worker2-pr668-functional.mjs' -Destination (Join-Path $qaRoot 'review/customer/worker2-pr668-functional.mjs')
git -C (Join-Path $qaRoot 'review-customer-options') rev-parse HEAD
Get-FileHash -Algorithm SHA256 -LiteralPath (Join-Path $qaRoot 'review/customer/worker2-pr668-functional.mjs')
node (Join-Path $qaRoot 'review/customer/worker2-pr668-functional.mjs')
```

預期 9 PASS／0 FAIL，`V2_EDIT expected=3440 actual=3440`、`REORDER_PRICE expected=3440 actual=3440 issues=0`。其最後 JSON 的 `sha:ce790390...` 是原 hard-coded label，**不是**執行 checkout 身份；請保存前述 `git rev-parse HEAD` readback 作證據。原 reviewer 首次 failure log 沒有改写，亦沒有混入交接文件。

## 作者 b4ae57a8 build identity

```json
{
  "surface": "MFP_CUSTOMER_V3",
  "sourceCommit": "b4ae57a86d187bd58427ef6d09e487464da316b5",
  "sourceDirty": false,
  "sourceDigest": "20fb1c5baef9662acfab5915d7eb9c9400e5f5663c3a796aaf142ed739a3e351",
  "buildId": "9354d186654c3e0e307b904176b5182f7aba5314aefaf06b6cfe919d1e5b5239"
}
```

此 identity 屬於原 `b4ae57a8` 作者 build。接手者從交接文件 commit 重建時，Git commit／build time／build ID 會不同；不得把新 build 冒稱為這個 frozen build。

## GUI 證據與界線

Mobile 390×844、desktop 1280×900 都有正確 app title／route、READY consumer、可见畫面、無 framework overlay／page error／horizontal overflow。兩個 child 的完整 tuple 與 options 分離；explicit Clear、required completion、MULTI 上限及 SINGLE replacement 都有實際 interaction assertions。既有外部 header artwork 被離線 fixture 刻意阻擋，是唯一預期 resource error。

以下四張都是合成資料來源的作者截圖；未展示正式訂單／付款。

![Mobile child options](customer-qa/customer-integration-mobile.png)
![Desktop child options](customer-qa/customer-integration-desktop.png)
![Mobile reorder result reload](customer-qa/customer-integration-mobile-reorder-jar.png)
![Desktop reorder result reload](customer-qa/customer-integration-desktop-reorder-jar.png)

正式 admission、V3 Jar reorder／line-edit entry、nested child option names summary 仍是未完成項；見 [Customer README](CUSTOMER_README_2026-10-06.md)。Source test／fixture PASS 不能替代 host／部署／付款／實體打印驗證。外部 `mfk-owner` build check 與 GitHub source checks 的實際狀態應分開回報。
