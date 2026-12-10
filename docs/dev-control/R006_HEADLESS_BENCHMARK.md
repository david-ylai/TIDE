# R006｜資料導向戰鬥核心的本機基準

程式起點 `83ab818259dacdb982158995563776eeb9c0bda0`。驗證既有固定步進批次已能處理約定場景；不導入 ECS、SoA、不改碰撞／配平／頻率。暫存陣列試驗未證實整體改善，已撤回，沒有提交遊戲程式變更。

## R006-A｜固定輸入與接戰

- [Headless harness](../../scripts/r006-headless.ts) 透過現有 `ArmyBattle`／`BattleSimulation.step` 開戰。三個固定平原陣容各重複三次，每次 240 tick（20 Hz、12 秒）；初次以 500 人熱身 140 tick。指揮、移動、碰撞、箭矢及傷害照常執行，不使用時鐘縮放，不用 Canvas，不以空地行軍替代。
- 500 人：每方 240 普通士兵＋10 士官；1,000 人：每方 480＋20；2,000 人：每方 961＋39。場景寬 960／960／1288，高皆 1120；每個士官占一個真實戰場角色。陣容按固定兵種排序，沒有引入新 RNG。
- 三組都從第 18／19／18 tick 發生首筆傷害，後續有 223／222／223 個接戰後樣本（每次）；雙方都造成傷害。首輪兩軍各有 95／90、159／163、297／313 人陣亡。大場景只取 12 秒，不把未分勝負報成結算；另有 44 人對照場實際在第 464 tick 結束（我方勝，剩餘戰力 4.51 比 0）。

## R006-B｜階段成本與記憶體

Windows 10.0.19045 x64、Node 24.18.0、Intel Core i7-10700、16 邏輯 CPU、約 15.8 GiB RAM。測量版以 `--expose-gc` 每次部署前先回收，記錄部署前後、結束與每秒抽樣峰值；抽樣不是精確瞬間峰值。RSS 是含 Vite／Node 等宿主的整個程序，不是純戰鬥核心占用。

階段以 `BattleStepObserver` 認列。額外包裝單一實例的 `index.rebuild`，把碰撞內部重建移入索引欄，避免算兩次。外側計時涵蓋整個 `step`；每個分項 P95 各自計算，不加總為總 P95。下列為三次合併的接戰後樣本，單位 **ms／tick（平均／P95）**：

| 實際總人數 | 移動 | 索引重建 | 碰撞（不含重建） | 攻擊與傷害 | 整體 |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 500 | 1.75／2.38 | 0.36／0.43 | 1.66／1.92 | 0.19／0.32 | 4.12／4.95 |
| 1,000 | 3.46／4.31 | 0.81／1.01 | 3.43／4.03 | 0.35／0.50 | 8.36／10.01 |
| 2,000 | 7.43／9.12 | 1.94／2.58 | 7.17／8.20 | 0.70／0.97 | 17.97／21.27 |

基準抽樣峰值（各三次範圍）：

| 實際總人數 | JS heap（MiB） | 進程 RSS（MiB） |
| ---: | ---: | ---: |
| 500 | 61.0–62.1 | 167.2–168.9 |
| 1,000 | 77.7–98.2 | 234.5–237.7 |
| 2,000 | 108.3–113.9 | 251.7–252.9 |

[基準原始輸出](evidence/R006-baseline.stdout.txt) 另有全 240 tick 的各階段、每次實際命中、存活／死亡、索引重建次數、環境與記憶體抽樣明細。2,000 人時，移動約占平均成本 41%，碰撞約 40%；這組本機 headless P95 低於 20 Hz 的 50 ms tick 間隔，不代表手機、渲染、長戰或其他地形達標。

## 試驗決策與行為一致

[試驗 patch](evidence/R006-steering-trial.diff.txt) 僅在避讓重用查詢及阻擋陣列，減少中間 `filter`／`map` 結果，未改候選順序、碰撞或行為規則。[三次試驗原始輸出](evidence/R006-steering-trial.stdout.txt) 顯示接戰後整體平均／P95 分別為 **4.16／4.98、8.50／10.18、18.19／21.95 ms**。2,000 人的移動平均只從 7.43 到 7.35 ms，整體 P95 未改善；部分 heap 峰值下降，但不同規模未一致，RSS 沒有明顯分離。沒有足夠證據支持保留，因此恢復既有 runtime。

[基準逐 tick 摘要](evidence/R006-trace-baseline.stdout.txt) 與 [試驗逐 tick 摘要](evidence/R006-trace-steering-trial.stdout.txt) 完整 JSON 一致，另比對既有 [V3.1／V4 摘要](evidence/R006-trace-r002-recheck.stdout.txt)；[比對原始輸出](evidence/R006-trace-validation.stdout.txt) 確認全部一致且試驗可重新套用。獨立 trace 模式檢查每 tick 的角色位置／HP／目標、方陣命令、投射物、事件及結算，哈希不混入測時。

## 重現

```powershell
node --expose-gc node_modules/vite-node/vite-node.mjs scripts/r006-headless.ts -- --repeats=3
node node_modules/vite-node/vite-node.mjs scripts/r006-headless.ts -- --trace
```

若需重現未採用的試驗，在隔離工作樹套用試驗 patch，再執行相同指令。[47 項局部回歸](evidence/R031-R006-targeted-tests.stdout.txt)、[Typecheck](evidence/R031-R006-typecheck.stdout.txt) 與 [Lint](evidence/R031-R006-lint.stdout.txt) 均通過。沒有執行完整測試或戰役，也不把本次資料當成正式行動裝置效能驗收。
