# R001｜既有架構盤點

- 盤點日期：2026-12-10（台灣時間）。
- 工作區：`D:\IDLEARMY`；本機分支 `nightly/idlearmy-v4-v01`；套件 `4.0.0-alpha.1`。
- 程式基準：`a52759b2c928462bf2cca3c75512a5d80e0db099`。HEAD 包含 V4 近戰障礙修正；總控與本報告是未提交工作區資料。不代表已推送、已部署或已發布。
- 來源：正式步驟 R001-A／R001-B、`docs/IDLEARMY_Design_Record_2026-12-08.md` §1.4、§4.1～4.12、§5、§6，以及實際程式。遵循設計紀錄的已定／待定界線，未將建議改寫為正式遊戲規格。

## R001-A｜四類模組處置

| 處置 | 模組及程式位置 | 現況、理由與限制 |
| --- | --- | --- |
| **直接沿用** | `src/expedition/battle/simulation.ts`：`BattleSimulation.step()`；`soldier-store.ts`：`SoldierStore`；`view.ts`：`createBattleView()` | V3.1 和 V4 共用固定步進；單兵持有 HP、位置、目標及狀態，渲染讀唯讀視圖。保留無畫面入口與逐兵繪製，不為新渲染器複製模擬核心。 |
| **直接沿用** | `src/idlearmy/battle/army-battle.ts`、`deployment.ts`、`outcome.ts`、`src/idlearmy/progression.ts` | V4 目前已有部署、普通／進階編制、養成輸入與單場資料分離、下場滿血重建、逐兵絕對剩餘戰力。正式基礎戰力、平手及全滅提前判定不在此輪決定。 |
| **修改後沿用** | `src/expedition/battle/{regiment-formation,formation-march,movement,spatial-index,collision,terrain,combat}.ts` | 有 RBush、方陣命令、局部避讓及地形幾何；V4 用可選策略接入士官備援、軟接觸與近戰阻擋。尚無正式三排同兵種協同；長槍能合法跨友軍，不代表正式盾槍隊形 AI 已完成。規格確認後再補受限地形與隊形回歸。 |
| **修改後沿用** | `src/expedition/rendering/{renderer,unit-cache,pixel-unit,terrain-art}.ts`；`src/idlearmy/sandbox/game-controller.ts`；`tests/idlearmy-*.test.ts` | V4 走 Canvas 2D、既有像素素材與小規模偵錯流程。保留作測試、觀察或臨時顯示，不把它當正式 3D 美術或正式 UI。 |
| **重寫或新增** | 正式 V4 平台、畫面與資料：現有 V4 僅有 `src/idlearmy/{battle,data,sandbox}/`；可對照舊版 `src/expedition/{campaign,platform,ui}/` | 需獨立實作正式 3D 資產／渲染、分區部署、技能執行、V4 持久化養成與存檔、關卡及平台封裝；可以重用共用模擬與測試，不以 V3 複製品當正式版。 |
| **從 V4 正式流程排除** | 舊英雄技能、擊殺成長、傷兵回收與戰役進度：`src/expedition/battle/{engine,regiment-growth}.ts`、`src/expedition/campaign/progress.ts`；偵錯操作只留 Sandbox | 舊規則仍供 V3.1 使用，不移植為 V4 預設；V4 不加入士氣、潰逃或永久戰損。這是入口及依賴隔離建議，**不刪除** V2、V3.1、舊素材或存檔。 |

## R001-B｜入口與 Git 對照

- 預設：`src/main.ts:5` → `src/expedition/main.ts` → V3.1 `GameController` → `src/expedition/battle/engine.ts:17` 的 `BattleEngine`。它保留舊版英雄、戰役結算與 `tidefront.expedition.v3` 存檔。
- V4：`src/main.ts:4` → `src/idlearmy/main.ts:4` → `SandboxGameController` → `ArmyBattle` 及 Canvas `BattleRenderer`。V4 戰鬥不需瀏覽器即可步進，也未接 V3.1 存檔。V2 分支單獨保留。
- 兩版共用 `BattleSimulation`；`ArmyBattle` 明確啟用 `blockMeleeThroughObstacles`，`BattleTerrain` 預設關閉，用以隔離 V4 的近戰遮擋規則；目前只驗證近戰，不從近戰結果推定遠程地形遮蔽。
- 實際檢測 `git --no-optional-locks diff --name-only HEAD -- src tests package.json package-lock.json` 沒有輸出。套件與遊戲原始碼保持在上述 HEAD；總控檔為本機工作中的修改。

## 目前開發事實與風險

- 本次開始時 174 步中：35 IMPLEMENTED、64 PARTIAL、75 NOT_STARTED；節點級測試全為 NOT_TESTED、外部驗收收件 0。重新跑到的局部程式測試不是 R002～R174 的逐節點正式驗收。
- 正式核心尚依賴 V3 的固定兵種類型、地形配置與 Canvas。空間索引雖不是全員兩兩掃描，每步仍多次重建，需在後續實機及較大場景量測。現有 2D 測試不能視為千人 3D、手機、Steam 或大軍效能驗收。
- 正式部署、三排支援、士官技能效果、V4 存檔／養成、地圖與平台均未在 R001 實作。未確認的結算、資源與數值不自行補定。

## 實際證據

| 方法與輸入 | 預期 | 本輪實際 |
| --- | --- | --- |
| `git log -6 --oneline`、`git rev-parse HEAD`、`rg -n 'import\(|new SandboxGameController|extends BattleSimulation' src/main.ts src/idlearmy/main.ts src/idlearmy/battle/army-battle.ts src/expedition/battle/engine.ts`，基準 a52759b | 分開辨認 V3.1、V4 與共享核心，並據此分類 | 找到 V3.1 預設與 V4 查詢入口，皆接共用核心；對照上表完成四類處置。 |
| `node scripts/dev-control.mjs check` | 正式清單齊全且相依合法 | ESTABLISHED，174／174。 |
| `npm run typecheck` | 型別檢查正常退出 | 通過。 |
| `npm run test -- tests/idlearmy-foundation.test.ts tests/idlearmy-melee-terrain.test.ts` | 21 項相關測試，核對 120 秒、滿血重開、士官備援、獨立繪製與跨友軍近戰／硬地形 | 2 檔 21 項全通過（核心 17、長槍與地形 4）。 |

只執行 R001 的靜態與短回歸。未跑完整測試、戰役、效能壓測或發布。R001-A／B 證據待 ChatGPT 驗收；沒有 `APPROVED`、R002 或下一階段開工授權。
