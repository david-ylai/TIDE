# 目前任務｜V4.2 Phase B.3，等待技術複驗與人工試玩

**狀態：A.3 接敵改善，B.1～B.3 僅為授權實驗。** R045～R049 歷史技術通過紀錄保留，仍需 ChatGPT 複驗及使用者人工觀察；R050～R052 不重新驗收。歷史技術通過 50／174，目前維持 45／174、V4.2 10／16。R019 真正 3D 投影及反查仍延後。

- **本批交付**：[B.3 短場與限制](docs/dev-control/V42_PHASE_B3_VERIFICATION.md)。手機預設 `v4-engagement-regiment-tactics-1`，可切回 `v4-engagement-contact-wrap-1`（A.3）；原攻速／+15% 攻速獨立切換。
- **手機入口**：[V4 獨立試玩網站](https://david-ylai.github.io/idlearmy-v4-playtest/)與[發布及驗證流程](docs/dev-control/V4_MOBILE_PLAYTEST.md)。不取代人工驗收。
- **限制**：只支援本批步兵原型，不擴展正式兵種、配平或特效。維持原 E，歷史 E2 留在開發入口。
- **已登錄**：[V4.2 第一批](docs/dev-control/V42_ENGAGEMENT_VERIFICATION.md)七節點各 A／B 通過，通道許可及 V4.1 描述修正亦通過。正式寬度以正常方陣為尺度。
- **待確認及未授權**：R042 正式傷害公式仍未決；不開始 V4.3 或其他發展節點。
- **已登錄、未開工**：[V4.3 正式試玩 22 節完整規格](docs/dev-control/V43_FIRST_PLAYTEST_SPEC.md)與[交付規劃](docs/dev-control/V43_FIRST_PLAYTEST_PLAN.md)。先完成 V4.3 正式兵種與戰術 AI，才接試玩專用養成、自由部署、平原／三路峽谷與重挑。
- **Git 同步**：依 `AGENTS.md` 提交並推送本次授權範圍到 `nightly/idlearmy-v4-v01`，以遠端 SHA 核對。不合併 `main`、不發布 Release、不 Force Push。
- **停止條件**：同步及公開版本核對後停止，等待技術複驗與人工觀感，不自動進入 Phase C、Phase D 或 V4.3。

## 人工驗收關卡

| 階段完成時 | 使用者親自驗收 |
| --- | --- |
| V4.2 | 先以 1× 比較 A、原始 E、多方陣突破與支援、四種同配置布陣和窄橋。等速看 AI，再比較攻速。 |
| V4.3 | 技術驗收後，第一次正式試玩約 30～60 分鐘；使用者確認戰鬥、配置與重挑具有價值後，才進 V4.4。 |
| V4.4 | 技能、爽感及逆轉能力驗收。 |
| V4.5 | 完整遊戲循環驗收。 |

以上均由使用者操作並回饋，局部自動化測試不代替人工判定。
