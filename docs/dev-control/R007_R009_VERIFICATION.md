# R007～R009｜戰鬥邊界局部驗證

基準：`d59151e45a85085d36c8994b7ba5e15a8b45863a`（V4.0.0-alpha.1）。只加測試，未修改 `src/`、`legacy_v1/` 或管理工具。原有 RBush、SoldierStore、BattleSimulation 與配平不變；R001～R006、R031 的既有行為不需複驗。

## 共用場景與證據

[共用逐 tick 測例](../../tests/idlearmy-battle-boundaries.test.ts) 使用原有 [Sandbox 平原接戰部署](../../src/idlearmy/data/sandbox.ts)，雙方各 2 方陣、20 名士兵與 2 名士官。直接步進在第 464 tick（23.2 模擬秒）由藍方勝出；兩方陣亡 17／22 名，剩餘戰力 4.51／0。觀測到 162 筆傷害、39 筆死亡，336 個 tick 有在途箭矢。

比較含第 0 tick 和結算 tick 的完整戰鬥狀態：逐兵座標、HP、目標、狀態／冷卻，方陣與指令、投射物、戰鬥與表現事件、傷亡、戰力及結算。只忽略跨場必然不同的 session／event ID；不省略事件序號，不對位置或傷害四捨五入。快照僅用於測試，不進入遊戲渲染迴圈。

## R007｜戰鬥與渲染分離

- **A**：[靜態依賴檢查](../../tests/r002-boundaries.test.ts) 從 `ArmyBattle` 與 `FixedStepClock` 走訪本機傳遞依賴，不可進入宿主或 renderer，也拒絕瀏覽器專用全域、Canvas 類型及 CSS；相同核心另有 V3.1／V4 的 Node 無畫面回歸。
- **B**：純無畫面、每 tick 讀 `BattleView`，以及用模擬 Canvas／Context 呼叫真正的 `BattleRenderer`，三者的 465 份狀態逐一相同。渲染每 tick 循環 LOD 0～4 並核對活人繪製數。寫入、重定義或移除公開欄位均不能改變士兵、屬性、世界、投射物或巢狀事件內容；唯讀單兵物件維持同一個即時視圖。測試不是實際瀏覽器像素或 GPU 驗收。

## R008｜永久資料與戰鬥資料分離

- **A**：深度凍結兩軍的輸入（含名冊、部署座標），實戰中觀察到兩邊死亡及士官、普通士兵都會陣亡，戰後永久資料快照仍完全相同。
- **B**：用原輸入重新生成 44 名滿血角色；等級、兵種與原編制一致。新場第 0 tick 與舊場開局一致，不繼承目標、攻擊冷卻、控制、在途投射物或事件。測試額外在舊場留下控制狀態，反向以新場受傷死亡驗證舊場也不受影響。跨場數字 ID 可重用，戰鬥實體和 session 均獨立。

## R009｜固定時間步長

- **A**：維持 20 Hz，每 tick 0.05 模擬秒；`FixedStepClock` 將長幀輸入限在 0.25 秒內，積欠上限為 0.50 模擬秒，每幀最多 8 tick。步進回呼回傳 `false` 立即停止並清空積欠；結算後直接呼叫 `step()` 也不再改變狀態。
- **B**：30／60／120 FPS 分別經 696／1,392／2,784 幀，不規則切片經 359 幀，各自於相同第 464 tick 結算，逐 tick 與直接步進相符。長幀會捨棄超出限制的時間；不宣稱低幀率或背景長停頓下仍與牆鐘同步。

## 重現與原始輸出

```powershell
npm run typecheck
npm run lint
npm run test -- --maxWorkers=1 --reporter=verbose tests/idlearmy-battle-boundaries.test.ts tests/r002-boundaries.test.ts tests/idlearmy-foundation.test.ts tests/idlearmy-data-model.test.ts tests/expedition-clock.test.ts
```

[Typecheck](evidence/R007-R009-typecheck.stdout.txt)、[Lint](evidence/R007-R009-lint.stdout.txt)、[局部測試及場景輸出](evidence/R007-R009-targeted-tests.stdout.txt)。局部回歸同時驗證 120 秒結算、V3.1 時鐘及逐兵繪製。未執行完整遊戲測試、戰役或大軍效能基準，不代表手機效能達標。
