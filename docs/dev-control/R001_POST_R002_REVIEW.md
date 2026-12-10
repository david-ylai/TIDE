# R001｜R002 後局部複驗

- 原審：`a52759b2c928462bf2cca3c75512a5d80e0db099`，原始 [盤點](R001_ARCHITECTURE.md) 及 [正式回執](review-results/R001-CHATGPT-20261210-01.json) 不改。
- 複驗基準：`4aefffb167205a8101a212396af3b881ea19e3e8`，`nightly/idlearmy-v4-v01`，版本 `4.0.0-alpha.1`。遊戲原始碼和測試和 R002 程式基準 `a929b95f792d3df7483ee7a8a8d5ddf8b6a2ad60` 一致。
- 只送審架構變動、入口與新位置；維持 R001-A／B 原條件，不重做盤點或重跑戰鬥測試。

## R001-A｜四類處置的差異

| 處置 | 原盤點 → 新位置及結論 |
| --- | --- |
| 直接沿用 | 原 `src/expedition/battle/{simulation,soldier-store,view}.ts` 是實作位置，現在是 V3.1 相容出口；現行實作位於 [單一固定步進](../../src/battle-core/simulation.ts)、[單兵儲存](../../src/battle-core/soldier-store.ts)、[唯讀視圖](../../src/battle-core/view.ts)。V4 的 `ArmyBattle`、部署、單場結算及養成資料模型照原分類沿用。 |
| 修改後沿用 | 兵團命令、方陣行軍、移動、空間索引、碰撞、地形及攻擊的共用演算法改由 [共用組裝器](../../src/battle-core/kernel.ts) 與 [規則介面](../../src/battle-core/rules.ts) 接線。早期「核心直接讀 V3.1 規則」已排除；原型兵種分類及效果資料形狀仍保留。既有像素 Canvas 由宿主注入 [Sandbox 顯示介面](../../src/idlearmy/sandbox/renderer-port.ts)，僅作除錯視覺。 |
| 重寫或新增 | 正式 V4 部署、方陣協同、技能、關卡、養成／存檔、正式 3D 畫面及平台封裝仍不是本次交付。現有原型及介面不等於正式實作。 |
| 從 V4 正式流程排除 | V3.1 英雄、戰役、殺敵成長、傷兵回收與獎勵依舊由 Expedition 負責；V4 的 [組裝入口](../../src/idlearmy/battle/runtime.ts) 使用自己版本的原型數值及地形資料，不讀這些舊版功能。不刪 V2、V3.1 或舊素材。 |

## R001-B｜入口、基準與實際證據

- [主入口 L3](../../src/main.ts)：`?version=2` 仍載入 V2；預設載入 Expedition，經 [BattleEngine L18](../../src/expedition/battle/engine.ts) 與 [V3.1 規則組裝](../../src/expedition/battle/expedition-kernel.ts) 接共用核心。
- `?version=4` 經 [mountSandbox L5](../../src/idlearmy/main.ts) 和 Sandbox controller 建立 [ArmyBattle L17](../../src/idlearmy/battle/army-battle.ts)；Canvas 僅由主入口注入，核心可在無 DOM 執行。兩個戰鬥入口都繼承 [BattleSimulation L25](../../src/battle-core/simulation.ts)。
- [本輪原始輸出](evidence/R001-post-r002.stdout.txt)：核對 branch／SHA、入口行號；`git diff --exit-code a929b95f792d3df7483ee7a8a8d5ddf8b6a2ad60 -- src tests package.json package-lock.json legacy_v1` 無差異；原有 AST 傳遞依賴測例 **1 項通過、3 項未執行**；管理資料 174／174。
- [R002 交付證據](R002_IMPLEMENTATION.md) 的三場逐 tick 結果與 123 項局部測試為**既有紀錄**，不算本輪重跑。未驗證全戰役、正式 3D／平台與大軍效能。

R001 舊基準的 `APPROVED` 仍有效於舊版本；新版局部差異待外部複驗。
