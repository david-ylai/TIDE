# 總控工具驗證證據

日期：2026-12-09（台灣時間）。工作目錄：`D:\IDLEARMY`。程式盤點基準：`a52759b2c928462bf2cca3c75512a5d80e0db099`，活躍分支 `nightly/idlearmy-v4-v01`。此文件不是 ChatGPT 或人工的通過結論。

| 實際執行 | 結果 |
| --- | --- |
| `node scripts/dev-control.mjs check` | DRAFT 174／174，11 階段；來源 SHA-256、ID 原序、名稱及條件原文相符。沒有重複、缺漏、無效或循環依賴。 |
| `node --test scripts/dev-control/management.test.mjs` | 7 通過。包含拒絕重排及竄改、狀態不一致、草案假通過、敏感文字、最小範圍匯出、外部回執版本不符、重驗及歷史留存。測試用的模擬正式收件只存於已清除的隔離目錄。 |
| `node scripts/dev-control.mjs dashboard` | 以同一份主清單及狀態生成根目錄的離線 HTML。 |
| `node scripts/dev-control/audit-dashboard.mjs` | 本機 Edge 1366×768 圖形介面驗證通過：174 筆呈現、候選不計正式比率、第一階段 18 筆、搜尋 R009、顯示子條件與程式位置、狀態空結果、無執行錯誤。初次標籤定位失敗，補上明確可存取名稱後通過。 |
| `npm exec --offline -- eslint scripts/dev-control.mjs scripts/dev-control` / 專案 ESLint 本機入口 | 新管理工具與測試的 scoped Lint 通過。 |
| `git diff --name-only HEAD -- src tests package.json package-lock.json` | 無遊戲程式、既有遊戲測試或套件變更。 |

候選初始狀態：35 IMPLEMENTED、64 PARTIAL、75 NOT_STARTED。這些是本次看過的執行路徑，**非正式通過**；未執行遊戲節點測試，174 筆均維持 NOT_TESTED、兩條驗收線均保持 NOT_REVIEWED。沒有跑全套測試、遊戲建置、戰役或壓測。正式原表尚缺，先等待外部驗收及原表提供。

## 2026-12-10｜採用正式基準複驗

- 使用者已核定重建清單為正式開發步驟；上文為升格前紀錄，早期原表不再是建立正式基準的前置。
- `check` 通過：`ESTABLISHED`、174／174，仍校驗原序、原文、來源 SHA-256 及依賴。
- 7 項管理工具測試、限定範圍 Lint、Edge 離線儀表板檢查通過。實作、測試、驗收分別以 174 為分母。
- `DEV_STATUS.json` 及重建原文雜湊與升格前相同；未更新節點狀態或授權，未修改遊戲程式或執行遊戲測試。

## 2026-12-10｜R001 正式回執準備

- `node scripts/dev-control.mjs check`：`ESTABLISHED`、174／174。
- `node --test --test-reporter=spec scripts/dev-control/management.test.mjs`：8／8；在隔離 Git 儲存庫測試管理提交跨 HEAD、拒絕未追蹤程式、暫存程式修改、證據修改，以及已核准後的來源提交漂移；未建立任何正式回執。
- `evidence/R001-*.stdout.txt` 為既有獨立審查包的 stdout 逐位元複本，各檔 SHA-256 重新核對相同；原 stderr 皆為空。本輪沒有重跑局部遊戲測試或全套戰役。
