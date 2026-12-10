# 目前任務｜R031 空間索引與 R006 無畫面效能

**狀態：R031／R006 局部驗證完成，等待批次外部驗收。** R001～R005 維持原審查基準及歷史，不開始其他節點。

- **目標版本**：V4.0 戰鬥核心。
- **範圍**：先對照現有 [RBush](docs/dev-control/R031_SPATIAL_VERIFICATION.md) 與線性參考，再量測 R006 的約 500／1,000／2,000 人無畫面接戰。只有熱點證據支持時才改實作。
- **依賴**：R031 依賴 R005；R006 依賴 R005 及 R031。先完成 R031 開發端驗證，再做 R006。
- **Git 同步**：依 `AGENTS.md` 提交並推送本次授權範圍到 `nightly/idlearmy-v4-v01`，以遠端 SHA 核對。不合併 `main`、不發布 Release、不 Force Push。
- **禁止**：重跑完整戰役或完整遊戲測試、改配平、開發正式 3D／美術、減少士兵或降低模擬頻率、擴充驗收工具。
- **停止條件**：同步 [R031 查詢證據](docs/dev-control/R031_SPATIAL_VERIFICATION.md) 及 [R006 效能證據](docs/dev-control/R006_HEADLESS_BENCHMARK.md) 後停止，等待 ChatGPT 批次驗收。
