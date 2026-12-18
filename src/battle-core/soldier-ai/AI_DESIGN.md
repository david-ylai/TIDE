# IDLEARMY 士兵 AI｜STEP 08.5

V4.3 開發分支維護指南，2026-12-18。行為基準為 [STEP 08](../../../docs/dev-control/IDLEARMY_STEP08.md) 的 fcfb490。此次整理程式邊界，保留規則版本、資料結構、遊戲平衡與試玩預設。

## 修改位置

戰鬥程式從 [soldier-ai.ts](soldier-ai.ts) 匯入。資料層直接讀取 [ai-config.ts](ai-config.ts)。原本的檔案路徑保留轉匯出，修改行為請在本資料夾維護唯一實作。玩家無法指定單兵或敵陣目標。

| 要修改的行為 | 程式位置 | 目前的判斷 |
| --- | --- | --- |
| 單兵優先順序 | [soldier-ai.ts](soldier-ai.ts) | 已起攻的槍兵先完成攻擊。處理各兵種協同後，再判斷待命方陣可否原地攻擊。回傳 true 表示該步移動決策已完成 |
| 騎兵切入 | [cavalry-ai.ts](cavalry-ai.ts)、[mounted-line.ts](mounted-line.ts) | 優先尋找可容整陣通過的弓兵路線。有效側翼持續推進，落後或目標失效才重新評估。保留直行有期限及側界檢查 |
| 第二次撞擊 | [charge-follow.ts](charge-follow.ts) | 依首次方向和實際位移找第二名。受擋、轉向過大、進入通道或失去衝鋒地形時結束。首名仍能擋住續進 |
| 弓兵 | [archer-ai.ts](archer-ai.ts)、[ranged-distance.ts](ranged-distance.ts)、[ranged-support.ts](ranged-support.ts) | 下一箭準備完成後依近戰威脅、原鎖定、距離及 ID 選敵。射距、退讓和後排補位分開處理 |
| 盾兵 | [shield-ai.ts](shield-ai.ts) | 目標陣亡時檢查可攻擊敵人和同陣鄰盾，決定換敵、留守或恢復移動 |
| 槍兵 | [spearman-ai.ts](spearman-ai.ts)、[pike-support.ts](pike-support.ts)、[line-pike-support.ts](line-pike-support.ts) | 依雙方朝向及距離準備架槍。挑選前方鄰盾，檢查實際可站立與刺擊位置 |
| 劍士 | [swordsman-ai.ts](swordsman-ai.ts)、[local-targeting.ts](local-targeting.ts) | 近戰選敵考量距離、已鎖定人數、身後目標、原隊列及繞路成本。其他兵種也使用近戰接近和備用選敵。只改劍士時須以 meleeStyle 為 sword 限定 |
| 受阻 | [movement-recovery.ts](movement-recovery.ts) | 以是否接近目的地判斷進展。首次重試縮短到原時間的三分之一，保留碰撞和地形限制 |
| 方陣 | [squad-ai.ts](squad-ai.ts)、[regiment-flanks.ts](regiment-flanks.ts)、[relief.ts](relief.ts) | 命令計算前保留追兵並轉援。命令計算後按側翼、騎兵、待命順序處理。所有計畫及追擊紀錄按戰鬥建立 |
| 軍團 | [army-ai.ts](army-ai.ts) | 先保留已合法接戰和已驗證的騎兵路線，再按可達性、距離、壓力、兵種與預約選擇戰線 |

## 參數、版本與責任

| ai-config.ts 匯出 | 涵蓋範圍 |
| --- | --- |
| soldierPresets、integratedPreset | 六組累進測試設定與 STEP 08 整合開關 |
| chargeImpact | 首撞原始傷害為普攻加 30，第二撞為首撞原始傷害的 75%。每次最多兩名不同敵人，續進期限 6 步，硬直 3 步。地形、防禦及免疫仍會影響結算 |
| tacticalParameters、aiTiming | 軍團每 0.5 秒重判，承諾 1.5 秒。騎兵路線每 0.35 秒檢查，連續兩次失去進展才考慮重算。側翼評估間隔 0.2 秒 |
| targetingDefaults、cavalryDefaults、prototypeMeleeBehaviors | 選敵權重、弓兵退讓、騎兵路線、近戰隊列、盾牌防禦與槍兵後排支援的基礎值 |

- [v43-tactics.ts](../../idlearmy/data/v43-tactics.ts) 將純資料組裝成已驗證且凍結的遊戲設定。step08Trial 仍為 v43-soldiers-2-111111，step07Trial 仍為 v43-soldiers-1-111111。既有草原試玩沿用 v43B1Trial。需要改規則時應另建設定及版本，避免覆寫既有回放的行為。
- [kernel.ts](../kernel.ts) 依規則建立共用服務。[movement.ts](../movement.ts) 在通道與控制狀態處理後呼叫單兵決策。接戰線、地形、高地、路徑、碰撞、行軍及面向仍由核心執行。[combat.ts](../combat.ts) 和 [charge.ts](../charge.ts) 保有攻擊、衝撞合法性、傷害、擊退與事件的結算權。
- 每場戰鬥各自建立 ArmyTactics 與 createSquadAI。禁止在模組全域儲存士兵、命令、計時器或路線。戰鬥狀態經由原有的 SoldierStore、SpatialIndex 和命令物件傳入。入場數值及共用物理門檻仍由遊戲提供。
- 本模組不依賴 UI、存檔、關卡、獎勵或部署程式。若只改士兵決策，從上表的檔案開始。若改公開介面、事件或戰鬥流程，須同步檢查核心呼叫端。不要在舊路徑建立第二份實作。

## 打包與重跑

在專案根目錄使用現有開發依賴。下列第一行可將入口與所需幾何工具打包成單一 ES 模組。單檔仍需要遊戲提供戰鬥資料與服務，不能單獨啟動遊戲。無須將編譯產物提交到 Git。

```sh
npx esbuild src/battle-core/soldier-ai/soldier-ai.ts --bundle --platform=browser --format=esm --target=es2022 --outfile=soldier-ai.mjs
npx esbuild src/idlearmy/battle/scenario-battle.ts --bundle --platform=browser --format=esm --target=es2022 --outfile=battle.mjs
npx tsc --noEmit --strict --noUnusedLocals --noUnusedParameters --target es2022 --module esnext --moduleResolution bundler --skipLibCheck --resolveJsonModule --types node scripts/step07.ts scripts/step07-grassland.ts scripts/step08.ts scripts/step085.ts
npx esbuild scripts/step07.ts --bundle --platform=node --format=esm --outfile=step07.mjs
npx esbuild scripts/step08.ts --bundle --platform=node --format=esm --outfile=step08.mjs
npx esbuild scripts/step085.ts --bundle --platform=node --format=esm --outfile=check.mjs
node step07.mjs
STEP08=1 node step07.mjs
AI_TRACE=1 EDGE_PROBE=1 node step08.mjs > current.jsonl
PREVIOUS=1 EDGE_PROBE=1 node step08.mjs > previous.jsonl
node check.mjs current.jsonl previous.jsonl
```

以上環境變數寫法適用 Bash。Windows PowerShell 可在每次執行前用 `$env:AI_TRACE="1"` 等方式設定，執行後清除。JSONL 請使用 UTF-8。

[step085.ts](../../../scripts/step085.ts) 檢查舊路徑與新入口物件一致、版本、錯誤設定拒絕及兩場戰鬥交錯執行。它從 [STEP 08 原始驗證表](../../../docs/dev-control/IDLEARMY_STEP08.csv) 比對兩個設定的各 32 組結果。另以[重構前詳細雜湊](../../../docs/dev-control/IDLEARMY_STEP085.csv) 比對新版 32 組的每步士兵狀態、受控、攻擊事件、續撞、方陣目標和待命等欄位。基準在 fcfb490 的戰鬥核心上加相同的記錄欄位產生，未將耗時納入雜湊。若基準不符，先找出差異再評估行為變更，不要直接更新基準。
