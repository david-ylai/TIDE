# R010、R011、R013、R014｜決策與戰鬥時間驗證

起點：`9faaede1213d165c40164831fe550efbda6ffc44`。本批不開發 R012，不改配平、正式勝負政策、渲染架構或美術資產。

## R010｜分層運算排程

- **A**：[DecisionSchedule](../../src/battle-core/decision-schedule.ts) 由 V4 的 `ArmyBattleSetup.decisionIntervals` 選用，以正整數 tick 分別設定索敵、方陣戰術與路徑規劃；不設定時保留原排程。不降低 `BattleSimulation.step` 頻率，不另設獨立計時器。
- 盤點：平地索敵原用 `thinkAt`，方陣原以 `refresh` 換目標，平面選路原用 `reconsiderAt` 及路況／命令判斷，高地原用共享地形圖與路徑快取。新窗口只限制一般索敵、換目標及週期性選路與高地重算；方陣接敵、等待、架槍、騎兵路線進度、局部避讓仍逐 tick 更新。目標死亡、隊伍消失、命令變更及路徑失效不等待下一窗口。
- **B**：[短場測例](../../tests/idlearmy-battle-schedule.test.ts) 實測 100 tick 內索敵／方陣戰術／路徑決策原為 835／28／28，新案例（9／53／47 tick）為 425／8／12；確認移動、碰撞及攻擊仍走完 100 tick，在途攻擊依 due tick 結算，不重複結算同一命中或死亡。另測死亡即時重搜及高地路線受阻即時重算。示例間隔不是正式推薦值。
- 未指定與明訂 1 tick 的兩場 V4 逐 tick 快照一致；[變更前](evidence/R010-default-before.stdout.txt)與[變更後](evidence/R010-default-after.stdout.txt)的 V3.1 接戰、V4 接戰、V4 時限摘要及逐 tick SHA-256 亦一致，[比對原始輸出](evidence/R010-default-comparison.stdout.txt)。不宣稱降低決策頻率仍有相同戰術選擇，也未重跑大型效能基準。

## R011｜120 秒結算

- **A**：保留 `ArmyBattle.resolveResult` 以 20 Hz × 120 秒計算截止 tick。暫用戰力使用注入的每兵基礎值乘現有 HP 比例，再以兩軍絕對總量比較；不定案平手、全滅提前結算或特殊攻城規則。
- **B**：第 2399 tick 無結果、雙方戰力 22／22；將測試箭矢排至第 2400 tick，實際命中後戰力成為 22／20，才結算藍方勝、120 模擬秒。平手回呼另驗證只觸發一次；已結算再呼叫 `step` 不變更 tick、事件、狀態或原結算物件。R011 未改既有運算程式。

## R013｜Sandbox 暫停

- **A**：實際 [SandboxGameController](../../src/idlearmy/sandbox/game-controller.ts) 保持繪製，但不自動進行模擬。測例在投射物飛行與冷卻中暫停，比對整份快照（tick、時間、HP、冷卻、傷害、投射物及事件）。手動單步仍可用。
- **B**：開始／暫停／重啟時間基準時清除積欠，由下一幀重新建立起算點，不計入跨過暫停邊界的經過時間；重新載入才會建立下一場。按鈕操作及畫面回歸另覆蓋桌面、手機尺寸。

## R014｜Sandbox 1x／2x／4x

- **A**：倍速循環沿用 `FixedStepClock`，只改牆鐘時間換取固定 tick 的速度。切換時清掉舊幀積欠；原 0.25 秒長幀上限、0.50 秒積欠及每幀最多 8 tick 不變。原「快進至結算」仍獨立。未測低效能裝置是否跑得到各倍速。
- **B**：[Sandbox 控制測例](../../tests/idlearmy-sandbox-controls.test.ts) 驅動實際控制器的 click／RAF，和直接固定步進逐 tick 比較 HP、位置、冷卻、碰撞結果、投射物、事件及結算。1x、2x、4x 及中途切換／暫停恢復都於第 464 tick 結算，快照一致。

## 重現與原始輸出

- [Typecheck](evidence/R010-R014-typecheck.stdout.txt)、[Lint](evidence/R010-R014-lint.stdout.txt)、[局部測試](evidence/R010-R014-targeted-tests.stdout.txt)均通過，10 檔共 79 項。局部測試輸出附完整 Vitest 參數；未執行全套測試或戰役。
- [Playwright／Edge 瀏覽器操作](evidence/R013-R014-browser.stdout.txt)：另以 1366×768、390×844 實際操作 Sandbox，含 Canvas 有畫面、倍速按鈕、暫停恢復、換場及 120 秒結算。啟動 Vite 後執行 `$env:IDLEARMY_URL='http://127.0.0.1:5182/?version=4'; node scripts/audit-idlearmy-sandbox.mjs`。
- 基準指令：`node node_modules/vite-node/vite-node.mjs scripts/r002-battle-trace.ts`，只執行上述三個小場。R007～R009 已外部驗收，新批次保留原驗收紀錄。
