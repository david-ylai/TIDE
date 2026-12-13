# 目前任務｜V4.3 Phase B（R068～R074），候選交付後停止

**狀態：使用者初步接受 Phase A，已授權 Phase B，不是正式 A／B 核准。** 同一規劃器整合職責、效用評分、軍團占用及切換承諾。R068～R072 有工程證據，R073／R074 為 PARTIAL；混戰騎兵接敵回歸仍待處理，不宣告整批品質通過。詳見 [本批紀錄](docs/dev-control/V43_PHASE_B_VERIFICATION.md)。

上一穩定試玩 2612132233；Phase B 候選規則 `v4-role-tactics-playtest-1`。新名稱與公開來源／部署 SHA 以 `playtest-release.json`、`playtest-build.json` 核對。

- **本批交付**：手機集中五場：五兵種職責、多陣分派、盾槍協同、正面後排側翼、突破支援；與 Phase A 同條件比較。八個 U 場景、歷史規則及 [Phase A 證據](docs/dev-control/V43_PHASE_A_VERIFICATION.md)仍保留。
- **手機入口**：[V4 獨立試玩網站](https://david-ylai.github.io/idlearmy-v4-playtest/)與[發布及驗證流程](docs/dev-control/V4_MOBILE_PLAYTEST.md)。不取代人工驗收。
- **限制**：R054 重量公式、R056 正式盾牌數值、R058 武器角度、R059 拒馬及 R065 正式衝鋒數值仍待決。既有少量騎兵繞行及效能尖峰不擴大微調；不保證指定勝負。盾牌現在有真實事件，不從外觀猜格擋。
- **已登錄**：[V4.2 第一批](docs/dev-control/V42_ENGAGEMENT_VERIFICATION.md)七節點各 A／B 通過，通道許可及 V4.1 描述修正亦通過。正式寬度以正常方陣為尺度。
- **待確認及未授權**：R042 正式傷害公式仍未決；不開始 R067、Phase C～E 或 V4.4。混戰騎兵延後接敵使 Phase C 品質條件尚未齊備；不再無限制試錯。
- **已登錄、部分授權**：[V4.3 正式試玩 22 節完整規格](docs/dev-control/V43_FIRST_PLAYTEST_SPEC.md)與[交付規劃](docs/dev-control/V43_FIRST_PLAYTEST_PLAN.md)。目前至 Phase B；養成、招募、自由部署、正式平原／三路峽谷及完整第一次試玩尚未開工。
- **Git 同步**：依 `AGENTS.md` 提交並推送本次授權範圍到 `nightly/idlearmy-v4-v01`，以遠端 SHA 核對。不合併 `main`、不發布 Release、不 Force Push。
- **停止條件**：完成 Phase B 候選部署後停止，等待 ChatGPT 複驗及使用者試玩。R045～R049 仍待複驗；不進 Phase C、D、E 或 V4.4；下一步先決定如何處理已揭露的混戰騎兵回歸。

## 人工驗收關卡

| 階段完成時 | 使用者親自驗收 |
| --- | --- |
| V4.2 | 以 1× 觀看弓兵停射位、騎兵中央／外側的接敵、第一次衝撞後的持續近戰，以及五兵種共存。 |
| V4.3 | 技術驗收後，第一次正式試玩約 30～60 分鐘；使用者確認戰鬥、配置與重挑具有價值後，才進 V4.4。 |
| V4.4 | 技能、爽感及逆轉能力驗收。 |
| V4.5 | 完整遊戲循環驗收。 |

以上均由使用者操作並回饋，局部自動化測試不代替人工判定。
