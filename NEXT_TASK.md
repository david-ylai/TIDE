# 目前任務｜V4.2 戰鬥品質 Phase A，等待技術複驗與人工試玩

**狀態：前兩次人工觀感均未通過。** R045～R049 原有技術通過紀錄保留，仍需 ChatGPT 複驗及使用者觀察 Phase A；R050～R052 不重新驗收。歷史技術通過 50／174，目前維持 45／174、V4.2 10／16。R019 真正 3D 投影及反查仍延後。

- **本批交付**：[正式設計規格](docs/dev-control/V42_COMBAT_QUALITY_DESIGN.md)與 [Phase A 短場及人工對照](docs/dev-control/V42_PHASE_A_VERIFICATION.md)。使用 `v4-engagement-experiment-1`，保留 `v4-frontline-v3` 作比較及其他歷史版本。
- **手機入口**：[V4 獨立試玩網站](https://david-ylai.github.io/idlearmy-v4-playtest/)與[發布及驗證流程](docs/dev-control/V4_MOBILE_PLAYTEST.md)。不取代人工驗收。
- **限制**：C 後陣後續有實際命中，但開局仍被前陣限制，首擊晚於 v3。整陣選側、斜向戰術路線及多戰區調度留給未授權的 Phase B。
- **已登錄**：[V4.2 第一批](docs/dev-control/V42_ENGAGEMENT_VERIFICATION.md)七節點各 A／B 通過，通道許可及 V4.1 描述修正亦通過。正式寬度以正常方陣為尺度。
- **待確認及未授權**：R042 正式傷害公式仍未決；不開始 V4.3 或其他發展節點。
- **已登錄、未開工**：[V4.3 正式試玩 22 節完整規格](docs/dev-control/V43_FIRST_PLAYTEST_SPEC.md)與[交付規劃](docs/dev-control/V43_FIRST_PLAYTEST_PLAN.md)。先完成 V4.3 正式兵種與戰術 AI，才接試玩專用養成、自由部署、平原／三路峽谷與重挑。
- **Git 同步**：依 `AGENTS.md` 提交並推送本次授權範圍到 `nightly/idlearmy-v4-v01`，以遠端 SHA 核對。不合併 `main`、不發布 Release、不 Force Push。
- **停止條件**：同步後停止。Phase A 技術複驗與人工觀感前，不自動進入 Phase B，也不開始 V4.3。

## 人工驗收關卡

| 階段完成時 | 使用者親自驗收 |
| --- | --- |
| V4.2 | 從 [Phase A](http://127.0.0.1:5177/?version=4&preset=experimentA) 或 [v3 基準](http://127.0.0.1:5177/?version=4&preset=experimentAv3) 開始。以 1× 比較同字母 A（正面）、B（寬敵線）、C（前後雙陣）及 D（自然戰損）。 |
| V4.3 | 技術驗收後，第一次正式試玩約 30～60 分鐘；使用者確認戰鬥、配置與重挑具有價值後，才進 V4.4。 |
| V4.4 | 技能、爽感及逆轉能力驗收。 |
| V4.5 | 完整遊戲循環驗收。 |

以上均由使用者操作並回饋，局部自動化測試不代替人工判定。
