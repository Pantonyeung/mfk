# MFK 全系統 Final PRD V2.0｜接手里程碑

日期：2026-10-05  
狀態：PRD_V2_SOURCE_CONSOLIDATED_READY  
分支：handoff/MFK-FINAL-PRD-V2-20261005

## 本輪完成
- 綜合以下 9 份資料重新建立全系統 PRD：
  - MFK Final PRD V1 2026-10-04
  - Owner SMT FINAL V1.0
  - Owner SMT Working V2.5
  - Customer Owner V1.1 FINAL
  - Customer Final Gap Audit R4
  - Admin 完整報告
  - POS 完整報告
  - Customer 完整報告
  - SMT UI 優化記錄
- 新 PRD 不新增 Owner 產品決策；只做來源裁決、衝突收口及可開發化整理。
- 2026-10-04 Final PRD 為最高來源；舊文件直接衝突時以其為準。
- 將產品要求與指定 SHA 實作證據分離，要求所有工程開工前 fresh-read current main。

## 已收口的重要衝突
1. Formal Commit 不是所有流程都等 Payment Confirm：Walk-in Takeaway 通常係；Dining / Customer PAY_AT_STORE 可先正式接受後付款。
2. Customer Quote 改為 Published Local Pricing + Store Kernel 本地同版本 bounded compare；禁止 server-side per-cart quote。
3. Customer status 不做固定 polling；Doorbell / event-driven + targeted readback。
4. ETA 不驅動 Order state；Production Countdown 與 ETA 分離。
5. V1 POS 不再建立第二個「已取餐」engine；POS Completion 投影 Customer「可取餐」。
6. Dining 以 Dynamic Table Registry 為正式來源；舊 3×3 只作 fallback/history。
7. V1 不做堂食桌台轉移／合併／拆分。
8. Capacity V1 不建立複雜 Override Engine；用 today operational state 的人工 reopen / remaining correction。
9. Customer 正式 Order 修改不再新增 App 第二確認 UI；用 WhatsApp / phone 協議。
10. Customer Membership / Seeds / Coupon 保留 canonical 規則，但放 Store Core 後，不阻首輪真店主鏈。

## 交付
- DOCX：MFK_全系統_Final_PRD_V2.0_2026-10-05.docx
- TXT：MFK_全系統_Final_PRD_V2.0_2026-10-05.txt
- Google Drive：
  https://docs.google.com/document/d/1MHvFSRtrDM8LNHcwWwaVb01X3JAgvy1q/edit?usp=drivesdk&ouid=117932741786673783760&rtpof=true&sd=true

## 下一步
Phase 0：Design Brief / Design System  
Phase 1：Store Core  
Phase 2：Admin upstream  
Phase 3：Customer  
Phase 4：Dining  
Phase 5：Sold-out / Capacity  
Phase 6：Day Close / Reporting  
Phase 7：External / Hardening

## 工程守門
- 不建立第二 Order / Pricing / Payment / Print / Sync / Auth authority。
- Fake data / mock success 只能標 Prototype。
- CI Green / Build Success / UI 可點 / OTA Published 不等於完成。
- 真 printer / Android / Room / LAN / Keeta 等要獨立真機／外部證據。
