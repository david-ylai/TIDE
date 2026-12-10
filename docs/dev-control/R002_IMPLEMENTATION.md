# R002｜模組化戰鬥核心與驗收證據

基準：`68d17a0588804d8ea41f0f8e6391cabcded89f17`。版本：`4.0.0-alpha.1`。本輪只處理 R002-A／B，未調整戰鬥數值、關卡、養成、存檔或 V2。

## 前置驗證

- 開工前用 `node scripts/dev-control.mjs import-review docs/dev-control/review-results/R001-CHATGPT-20261210-01.json --confirm-external` 匯入使用者提供的回執。R001 為 `APPROVED`，`check` 回報 174／174，才確認 R002 規格並切換任務。
- 回執的 `allowNext: false` 與原始基準均保留。R002 開工來自使用者的獨立授權。R002 改動受審來源後，現行 R001 經既有 `revalidate` 標為需複驗，歷史回執仍是原基準正式通過。

## 重構前後的依賴

| 模組 | 重構前 | 重構後 |
| --- | --- | --- |
| 固定步進 | 兩版暫共用 `expedition/battle/simulation.ts`，在模擬內讀 V3.1 平衡、預設兵與遠征效果。 | `src/battle-core/simulation.ts` 是唯一 V3.1／V4 步進，版別注入 `kernel`、部署、策略及結算。順序仍為索引、移動、碰撞、位移、索引、攻擊、結算。V2 保留既有獨立入口。 |
| 兵員與空間 | `SoldierStore`／`SpatialIndex` 硬讀原版兵種、容量。 | `soldier-store.ts` 以注入的預設屬性和單位設定驗證實體；`spatial-index.ts` 以注入容量重建 RBush 和查詢目標，個體 ID 及 HP 邏輯不改。 |
| 戰鬥與事件 | `CombatSystem`、`BattleEvents` 直接讀原版技能、獎勵、平衡及表現設定。 | `combat.ts` 執行共用攻擊與傷害；`hero-policy.ts` 讓 V3.1 注入英雄技能；`combat-effects.ts` 提供已解析戰鬥修正介面，V4 注入空效果，沒有英雄處理器或遠征獎勵表。事件受 tick 和單場序號識別，視圖只暴露凍結資料。 |
| 指揮與隊形 | 方陣指揮、行軍、地形與碰撞各自讀 V3.1 資料。 | `regiment-formation.ts` 決定兵團意圖；`formation-march.ts` 決定錨點和站位；`movement.ts` 做局部位移。都是共用演算法，由版別注入隊形、地形、索引及數值。V4 的 120 秒和軍團結算仍由 `ArmyBattle` 負責。 |
| 顯示 | V4 Sandbox 直接匯入 V3.1 Canvas 控制及相關平衡檔。 | `domain.ts`、`view.ts` 暴露穩定逐兵 ID、陣營、方陣、角色、座標、朝向、HP、狀態及 tick 事件。凍結外層、集合、內部唯讀投影；無每幀深拷貝、無 Worker。Canvas 由 `src/main.ts` 當成除錯顯示器注入，不是 V4 模擬或控制器的依賴。 |

方向：V3.1 `expedition-kernel.ts` 或 V4 `battle/runtime.ts` → `BattleRules`／`createBattleKernel` → 同一套 `BattleSimulation` → 唯讀 `BattleView`／事件 → Canvas 或未來 3D 顯示器。V3.1 原匯入位置保留為相容出口，沒有第二套演算法。V4 士兵暫用數值、場景幾何只從 `src/idlearmy/data/prototype-battle-rules.ts` 與 `prototype-terrain.ts` 載入。尚未確認公式不使用這些原型值當正式規格。

## 可重現驗收

- `node node_modules/vite-node/vite-node.mjs scripts/r002-battle-trace.ts`：相同輸入重複執行。V3.1 固定 seed 502，雙版本不新增 RNG。摘要包含逐 tick 位置、朝向、目標、HP、狀態、攻擊開始、戰鬥事件（排除每場識別字串）、存活、死亡、傷害及結算。
- [重構前原始輸出](evidence/R002-battle-before.stdout.txt) 與 [重構後原始輸出](evidence/R002-battle-after.stdout.txt) 的 JSON 及三場逐 tick SHA-256 一致。V3.1：369 次出手、51 名陣亡、295 tick 結算。V4：281 次出手、39 名陣亡、464 tick 結算。V4 逾時：第 2,400 tick 正好 120 秒，剩餘戰力 22 比 11。
- [局部測試原始輸出](evidence/R002-targeted-tests.stdout.txt)：11 檔、123 項通過。涵蓋 V4 核心及近戰地形、V3.1 橋梁／碰撞／高地、技能與既有逐兵繪製。新測試遍歷共用核心和整個 V4 的 TypeScript 靜態、型別及傳遞依賴；另實際改變 V3.1 步兵設定，確認 V3.1 有變，V4 同場結果完全不變。
- [Typecheck](evidence/R002-typecheck.stdout.txt)、[Lint](evidence/R002-lint.stdout.txt)、[管理工具短測試](evidence/R002-management.stdout.txt)及 [Web 建置](evidence/R002-build.stdout.txt)。沒有執行 15 關完整戰役或大型效能壓測。

## 尚保留的相容耦合與風險

- 中立核心仍使用原型步兵、長槍、遠程、騎兵分類，以及相容的攻擊／突擊／效果資料形狀；V4 不載入 V3.1 規則資料，也未新增正式兵種或能力。本輪未重做效果協定、方陣協同或更換儲存結構。
- 瀏覽器外層仍刻意共用 V3.1 Canvas 像素素材與顯示配置；只透過 `SandboxRenderer` 消費視圖。這是除錯美術依賴，不是模擬依賴。尚未做 3D、行動真機、Steam 或大軍效能驗證。
- 局部場景和原始輸出不等於整套戰役行為已驗證，不代表 R003 或其他節點啟動。
