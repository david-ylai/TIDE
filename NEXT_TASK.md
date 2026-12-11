# 目前任務｜V4.2 技術驗收完成，等待人工觀感

**狀態：R045～R052 各 A／B 技術通過；V4.2 Sandbox 等待使用者約 10 分鐘觀感檢查。** 累計技術驗收 50／174；V4.2 15／16。R019 真正 3D 投影及反查仍延後。

- **本批交付**：[V4.2 第二批原戰線與結算](docs/dev-control/V42_FRONTLINE_VERIFICATION.md)及[接敵品質補強](docs/dev-control/V42_COMBAT_QUALITY_VERIFICATION.md)。新版用 `v4-frontline-v2`，保留 `v4-frontline-v1` 歷史重現。
- **已登錄**：[V4.2 第一批](docs/dev-control/V42_ENGAGEMENT_VERIFICATION.md)七節點各 A／B 通過，通道許可及 V4.1 描述修正亦通過。正式寬度以正常方陣為尺度。
- **待確認及未授權**：R042 正式傷害公式仍未決；不開始 V4.3 或其他發展節點。
- **已登錄、未開工**：[V4.3 正式試玩 22 節完整規格](docs/dev-control/V43_FIRST_PLAYTEST_SPEC.md)與[交付規劃](docs/dev-control/V43_FIRST_PLAYTEST_PLAN.md)。先完成 V4.3 正式兵種與戰術 AI，才接試玩專用養成、自由部署、平原／三路峽谷與重挑。
- **Git 同步**：依 `AGENTS.md` 提交並推送本次授權範圍到 `nightly/idlearmy-v4-v01`，以遠端 SHA 核對。不合併 `main`、不發布 Release、不 Force Push。
- **停止條件**：同步驗收文件後停止。等使用者回報實際觀感，再決定進入 V4.3 或先補強 V4.2 戰線。

## 人工驗收關卡

| 階段完成時 | 使用者親自驗收 |
| --- | --- |
| V4.2 | 從 [新版 Sandbox](http://127.0.0.1:5177/?version=4&preset=qualityLine) 開始，核對 `v4-frontline-v2`，使用 1× 進行約 10 分鐘；依 A～F 切換，觀察後排、碰撞抖動、補位與盾槍原型。可暫停、重置及開啟診斷。 |
| V4.3 | 技術驗收後，第一次正式試玩約 30～60 分鐘；使用者確認戰鬥、配置與重挑具有價值後，才進 V4.4。 |
| V4.4 | 技能、爽感及逆轉能力驗收。 |
| V4.5 | 完整遊戲循環驗收。 |

以上均由使用者操作並回饋，局部自動化測試不代替人工判定。
