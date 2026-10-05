# MFK 單店落地版 Capability Map R1

日期：2026-10-04  
狀態：`OWNER REVIEW REQUIRED`  
基線：`2e32fb87b2c84801b11a5ea6b2102a00f2a3104c`

## 1. 本輪唯一目標

盡快交付一套可以在一間實體店正式營運的 MFK。

本輪只服務一間店。任何多店、集團、加盟、跨店或企業級通用化設計均不屬於本輪範圍；將來業務真正發展到需要多店時，再按當時需求重新設計，不為未知將來預建平台。

## 2. 已鎖定假設

1. 系統只有一個正式店舖身份；現有 `storeId` 可保留作資料、外部接口及冪等相容鍵，但不建立店舖管理功能。
2. 同一間店可以有 MFP Pad、MFP Mobile、Customer、Keeta、Admin／Owner 等不同端口；多端口不等於多店。
3. Admin 是 Menu、分類、產品、價格、Combo、規則及營運設定的唯一發佈者。
4. Owner 是 Admin 內的只讀 Mobile Surface，只看報表、歷史、同步及診斷，不修改正式設定。
5. MFP Pad 與 MFP Mobile 都可直接建立正式訂單；Mobile 不需要 Pad Accept。
6. MFP 使用本地已驗證的 Menu／Pricing facts 計價；Customer 亦不逐項向 Cloud 報價。
7. Customer 與 Keeta 是訂單入口，不建立第二個 Order／Pricing／Payment Engine。
8. V2、V3 及已驗收 UI／交易能力先做 `KEEP / REPAIR / RECOMPOSE / DROP` 判定；不因版本名稱而整套重寫。

## 3. Capability Map

| Module id | 單店責任 | 依賴 |
|---|---|---|
| `identity-session` | Admin、Owner、MFP Pad／Mobile、Customer 所需的登入、角色、裝置及 24 小時 session；記住裝置不保存明文密碼 | — |
| `admin-config` | 單店 Menu、分類、產品、價格、Combo、規則、付款方式、打印及營運設定的草稿、驗證、發佈和歷史 | `identity-session` |
| `config-delivery` | 將 Admin 已發佈資料準確送到 MFP、Customer、Keeta projection；版本、hash、原子套用、readback、重連補回；禁止高頻 polling | `admin-config` |
| `mfp-orders` | Pad／Mobile 共用正式交易核心；本地計價、購物車、堂食／外賣、付款、M／F 顯示單號、永久 `orderId`、冪等及重連同步 | `identity-session`, `config-delivery` |
| `device-operations` | Pad 執行打印、錢箱及硬件工作；正式交易與物理結果分開記錄，離線後可補做但不盲目重複 | `mfp-orders` |
| `customer-ordering` | Customer PWA 開啟購物時原子取得最新完整 Menu，不閃舊價；當次購物價格承諾；提交到同一 MFP 訂單入口 | `identity-session`, `config-delivery`, `mfp-orders` |
| `keeta-ingress` | 使用現有 Keeta 合約接收、去重及映射訂單；不虛構接口、不建立第二交易核心 | `config-delivery`, `mfp-orders` |
| `reporting-read-model` | MFP 成交、付款、退款、取消及日結事件上傳成只讀報表；Admin／Owner 顯示同步時間及落後狀態 | `mfp-orders` |

## 4. 建設次序

```text
identity-session
      ↓
admin-config
      ↓
config-delivery
      ↓
mfp-orders
      ├── device-operations
      ├── customer-ordering
      ├── keeta-ingress
      └── reporting-read-model
```

每個 module 獨立寫規格、驗收及落地。未完成上游正式合約，不以 UI 假資料宣稱下游完成。

## 5. 本輪明確不做

- 多店建立、店舖切換、店舖群組、加盟商或租戶管理。
- 跨店 Menu 差異、跨店庫存、調貨、共享產能或跨店訂單。
- 總部／區域／分店多層權限及審批。
- 跨店報表、排行榜、合併日結或集團財務。
- 按店舖分片、跨區域複寫、多區容災或企業級 active-active。
- 為未知店舖數量預建通用 workflow、規則引擎或 plugin 平台。
- 同一張訂單在多個離線端同時修改後自動合併。
- 新 CRM、會員、積分、Marketing Automation 或複雜庫存系統。
- 重做已存在而且通過驗收的 UI、Keeta 合約、Store Kernel、Pricing、Payment、Print 或 Fulfillment authority。

## 6. 單店設計規則

- 產品畫面不出現店舖選擇器、切店入口或多店設定。
- API 不新增 `list stores`、`switch store`、店舖群組或租戶路由。
- 所有正式資料均綁定唯一既定店舖身份，拒絕其他店舖身份輸入。
- 可以保留現有 `storeId` 欄位以避免破壞已驗收合約，但不得因此擴展多店功能。
- 新抽象必須解決本輪已存在的單店問題；「將來可能多店」不是新增抽象的理由。
- 成功標準是單店營運正確、快速、可恢復，不是平台通用性。

## 7. 下一個審批 Gate

Owner 只需確認：

1. 上述八個 module 是否覆蓋今次單店落地範圍；
2. 是否接受列出的建設次序；
3. 是否接受「多店將來重新設計」，今版不預建。

批准本 Capability Map 後，下一步只為第一個 module 寫正式 Spec；本文件本身不授權 Runtime、部署、OTA 或 production cutover。
