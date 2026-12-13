# 目前任務｜V4.3 B.1 混戰騎兵接敵修正，交付後停止

**狀態：使用者轉交 ChatGPT 對 c4439e1 的審查：R068～R072 保留原型功能、R073 品質未通過、R074 部分實作，不是全部正式 APPROVED。** 已授權 B.1，第二組有界修正恢復 T1 初始接敵；77 項必要回歸與兩項因果控制通過，仍待技術複驗及人工試玩。詳見 [B.1 紀錄](docs/dev-control/V43_B1_VERIFICATION.md)，原 [Phase B 紀錄](docs/dev-control/V43_PHASE_B_VERIFICATION.md)保留。

本次試玩 2612140208，規則 `v4-role-tactics-reengage-1`，同場比較 2612140142／`v4-role-tactics-playtest-1`。Phase A、原 B 與第一組試驗規則均保留；公開來源／部署 SHA 以 `playtest-build.json` 核對。

- **本批交付**：手機集中五場：五兵種職責、多陣分派、盾槍協同、正面後排側翼、突破支援；與 2612140142 原 Phase B 同條件比較。八個 U 場景、歷史規則及 [Phase A 證據](docs/dev-control/V43_PHASE_A_VERIFICATION.md)仍保留。
- **手機入口**：[V4 獨立試玩網站](https://david-ylai.github.io/idlearmy-v4-playtest/)與[發布及驗證流程](docs/dev-control/V4_MOBILE_PLAYTEST.md)。不取代人工驗收。
- **限制**：R054 重量公式、R056 正式盾牌數值、R058 武器角度、R059 拒馬及 R065 正式衝鋒數值仍待決。既有少量騎兵繞行及效能尖峰不擴大微調；不保證指定勝負。盾牌現在有真實事件，不從外觀猜格擋。
- **已登錄**：[V4.2 第一批](docs/dev-control/V42_ENGAGEMENT_VERIFICATION.md)七節點各 A／B 通過，通道許可及 V4.1 描述修正亦通過。正式寬度以正常方陣為尺度。
- **待確認及未授權**：R042 正式傷害公式仍未決；不開始 R067、Phase C～E 或 V4.4。本批兩組試驗已用完；全場騎兵命中與效率仍未完全還原 Phase A，待外審及人工回饋，不追加調參。
- **已登錄、部分授權**：[V4.3 正式試玩 22 節完整規格](docs/dev-control/V43_FIRST_PLAYTEST_SPEC.md)與[交付規劃](docs/dev-control/V43_FIRST_PLAYTEST_PLAN.md)。目前至 Phase B；養成、招募、自由部署、正式平原／三路峽谷及完整第一次試玩尚未開工。
- **Git 同步**：依 `AGENTS.md` 提交並推送本次授權範圍到 `nightly/idlearmy-v4-v01`，以遠端 SHA 核對。不合併 `main`、不發布 Release、不 Force Push。
- **停止條件**：完成 B.1 部署後停止，等待 ChatGPT 複驗及使用者試玩。R045～R049 仍待複驗；R073／R074 不自行改為 APPROVED，不進 Phase C、D、E 或 V4.4。

## 人工驗收關卡

| 階段完成時 | 使用者親自驗收 |
| --- | --- |
| V4.2 | 以 1× 觀看弓兵停射位、騎兵中央／外側的接敵、第一次衝撞後的持續近戰，以及五兵種共存。 |
| V4.3 | 技術驗收後，第一次正式試玩約 30～60 分鐘；使用者確認戰鬥、配置與重挑具有價值後，才進 V4.4。 |
| V4.4 | 技能、爽感及逆轉能力驗收。 |
| V4.5 | 完整遊戲循環驗收。 |

以上均由使用者操作並回饋，局部自動化測試不代替人工判定。
