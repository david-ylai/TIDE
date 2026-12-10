# R003～R005｜資料模型局部驗證

開工基準：`c105f3d0269fb9ad06e0f349d3cdb17acd471f5c`，套件 `4.0.0-alpha.1`。依使用者已採認的 R001／R002 結論執行批次。實作照舊，只新增 [資料模型測例](../../tests/idlearmy-data-model.test.ts)。三個節點各自送審，不自設正式通過。

| 子條件 | 測例與實際結果 | 程式位置 |
| --- | --- | --- |
| R003-A | 玩家 40 陣通過，敵軍 41 陣通過；玩家第 41 陣被拒絕。只部署不步進；各 440／451 人（含士官），共 891 個獨立 ID。對兩方分別造成一名陣亡後，養成輸入不變，重建各 22 人滿血。 | [ArmyBattle](../../src/idlearmy/battle/army-battle.ts)、[deployArmies](../../src/idlearmy/battle/deployment.ts)、[ArmyProgress](../../src/idlearmy/progression.ts) |
| R003-B | 每名戰鬥角色的陣營、軍團 ID 和各陣 ID 一致；兩軍可用同名方陣而不串接。重複或空白軍團 ID 均拒絕。 | [deployment.ts](../../src/idlearmy/battle/deployment.ts) |
| R004-A | 同兵種不同等級的方陣獨立，能力查詢收到各自進度與士官／普通士兵角色。既有短場景確認士官陣亡後，方陣仍行軍且造成實際傷害。 | [BattleFormation](../../src/idlearmy/battle/formation.ts)、[方陣進度](../../src/idlearmy/progression.ts) |
| R004-B | 10＋1、普通 20＋1、進階 25＋1 的人數正確；三陣的 58 個角色 ID 不重複，陣內槽位獨立。普通 Lv.30／進階 Lv.10 可部署；超過等級或人數上限、少於 10 名，或同軍重複方陣 ID 均拒絕。 | [foundation.ts](../../src/idlearmy/data/foundation.ts)、[deployment.ts](../../src/idlearmy/battle/deployment.ts) |
| R005-A | 以共享輸入 profile 生成後，逐人具有自身的 ID（不可覆寫）、HP／最大 HP、屬性、軍團與方陣歸屬、角色、座標、朝向、目標、狀態與攻擊／施法時間。 | [Soldier](../../src/battle-core/domain.ts)、[SoldierStore](../../src/battle-core/soldier-store.ts)、[Unit state](../../src/battle-core/unit-state.ts) |
| R005-B | 同一 tick 修改一名士兵 HP、屬性、座標、朝向、目標及攻擊／施法時間，其他 43 個角色（含士官與敵方）及輸入 profile 逐欄不變；拒絕來自別場的同數字 ID。 | [SoldierStore](../../src/battle-core/soldier-store.ts)、[資料模型測例](../../tests/idlearmy-data-model.test.ts) |

**原始輸出**：[25 項局部遊戲測試](evidence/R003-R005-tests.stdout.txt)（新增 8 項、既有 17 項）、[Typecheck](evidence/R003-R005-typecheck.stdout.txt)、[Lint](evidence/R003-R005-lint.stdout.txt)、[15 項管理工具測試](evidence/review-conversation-management.stdout.txt)。清單一致性 174／174。

未跑完整遊戲測試、戰役或大軍效能測試；891 人案例只驗證合法部署，不宣稱實戰效能。未開發 R006，沒有新增跨場持續 ID、正式敵軍上限、進階交易或技能數值。
