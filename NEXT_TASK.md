# 目前任務｜R002 模組化遊戲架構

**狀態：R002 實作與局部驗證交接，等待正式外部回執。** R001 正式回執成功匯入並於開工前核對為 `APPROVED`。

- **目標版本**：V4.0 戰鬥核心。
- **目前授權**：只執行 [R002 實作方案](docs/dev-control/R002_IMPLEMENTATION_PLAN.md)，以使用者的正式開發指令為準。
- **前置條件**：已核對 [R001 外部回執](docs/dev-control/review-results/R001-CHATGPT-20261210-01.json)；其 `allowNext` 仍為 `false`，採用獨立的 R002 開工授權。
- **規格**：保留 R002-A／B 原文，兩版共用模擬，版別規則隔離，唯讀戰鬥投影。
- **Git 同步**：依 `AGENTS.md` 提交並推送本次授權範圍到 `nightly/idlearmy-v4-v01`，以遠端 SHA 核對。不合併 `main`、不發布 Release、不 Force Push。
- **禁止**：更換引擎、調整玩法數值或開始 R003；不得自行批准回執。
- **驗收**：靜態與傳遞依賴檢查、兩版無畫面與逐 tick 比對、唯讀視圖、既有短戰鬥回歸。
- **停止條件**：同步並交付 [R002 代碼位置、基準及驗收證據](docs/dev-control/R002_IMPLEMENTATION.md)。不開始 R003；R001 歷史通過與現行來源需複驗兩者分開追蹤。
