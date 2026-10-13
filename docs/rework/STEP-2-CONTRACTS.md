# 第 2 步：戰鬥契約與生命週期

日期：2026-10-05。範圍只到第 2 步；未開始第 3 步的 AI／接敵／補位改良。

## 狀態 Ownership

```mermaid
flowchart TD
  UI[View / DOM] -->|action| Controller[GameController]
  Controller -->|開始 / 招募 / 陣型 / 結算| Campaign[campaign/progress]
  Campaign --> Run[RunState / RosterEntry]
  Run -->|BattleSetup| Engine[BattleEngine: fixed tick scheduler]
  Engine --> Movement[Movement / Squad tactics / Collision / Motion]
  Engine --> Combat[CombatSystem: attack / charge / scheduled impact]
  Combat -->|hurt once| Store[SoldierStore: HP / death / counts / wound IDs]
  Store -->|actual HP change| Events[Gameplay facts: synchronous delivery]
  Combat -->|resolved displacement / impact facts| Events
  Events --> Stats[BattleStatistics / TrialTelemetry]
  Combat --> Visuals[Presentation events: bounded]
  Engine --> Projection[Frozen BattleView]
  Projection --> Renderer[BattleRenderer / UnitFrameCache]
  Visuals --> Cursor[PresentationCursor: one-shot deduplication]
  Engine --> Lifecycle[Lifecycle: wipe before victory before timeout]
  Lifecycle -->|BattleResult| Campaign
  Controller --> Repo[SaveRepository: validate / migrate / persist]
```

| 資料                                                    | 寫入責任                                                     | 不得做的事                             |
| ------------------------------------------------------- | ------------------------------------------------------------ | -------------------------------------- |
| RosterEntry                                             | campaign 招募／戰後傷兵標記                                  | renderer 刪兵、BattleArmy 死亡縮減名冊 |
| Soldier.hp、deathAt、alive/dead、傷兵 ID                | SoldierStore.hurt                                            | Combat 再次扣血、統計回寫 HP           |
| position、slot、squad order、實際位移                   | movement／deployment／collision／motion                      | UI 移動士兵、renderer 修改位置         |
| attackStarted、attackAt、attackTarget、cooldown、impact | CombatSystem                                                 | 畫面幀率決定傷害時點                   |
| hitUntil、death 取消攻擊                                | SoldierStore 的死亡／受擊入口                                | 死者完成尚未出手的攻擊                 |
| chargeDistance                                          | motion 累計／地形清除／消耗；Combat 呼叫 resetChargeDistance | 靠動畫猜測衝擊命中                     |
| 金幣、獎勵、傳承、run.phase                             | campaign domain actions                                      | DOM 直接寫入資源                       |
| 統計                                                    | Gameplay fact reducer                                        | 建立第二套傷害計算                     |
| 繪製、camera、LOD、視覺 cache                           | rendering                                                    | 以少畫士兵換效能、把多人合併成一個圖示 |

初始化由 deployment 建立單兵；位置解算是 movement domain 的幾個既有階段。Combat 決定擊退強度，但透過 motion.displaceFrom 解算位移。衝鋒距離維持既有累計／消耗契約，沒有改動衝鋒演算法。

## 三層軍隊資料

- `RosterEntry.id`：遠征名冊 ID，跨關保留；只存 kind／wounded，不複製整軍陣型選擇。
- `Soldier.id`：本場穩定 ID，不可改寫、不重用。死亡保留原位置的紀錄；部署完成後整個 units 陣列 freeze，不能 sort／splice／add。
- `Squad.members`：單兵 ID 清單，只協調隊列與命令；HP、damage、armor、radius、speed 仍在每名 Soldier。

以 `SoldierStore.get(id)`／`require(id)` 查目標與成員，不依賴陣列 index。陣亡 ID 用 Set 去重，結算仍按原部署順序輸出，避免重構改變第 1 步紀錄。

## 單兵狀態表

`state` 是唯讀推導值，不另外存一份可變 FSM。優先序：HP≤0 → dead；attackAt≥0 → windingUp；time<cooldown → recovering；其餘取 movementIntent。

| 目前狀態      | 可轉移至                                                     |
| ------------- | ------------------------------------------------------------ |
| marching      | engaging、holding、repositioning、windingUp、dead            |
| engaging      | marching、holding、repositioning、windingUp、dead            |
| holding       | marching、engaging、repositioning、windingUp、dead           |
| repositioning | marching、engaging、holding、windingUp、dead                 |
| windingUp     | recovering、marching、engaging、holding、repositioning、dead |
| recovering    | marching、engaging、holding、repositioning、windingUp、dead  |
| dead          | 無；同一狀態的重複觀測合法                                   |

恢復期指攻擊冷卻，不代表禁止移動。windingUp 到移動狀態允許攻擊取消或同 tick 已過冷卻；不得從 dead 回到活兵狀態。下一關是由 roster **另建新 SoldierStore**，不是修改本場死者。

測試逐 tick 檢查所有人的狀態轉移；沒有更改既有 AI 的搜索距離、追擊、射程或速度。

## 小隊命令與陣型

`SquadOrder` 有 destination、role（frontline／ranged／flanker）、targetSquad、side、phase、laneX、issuedAtTick、holdUntilTick、invalidWhen。

- 一般命令：保持到 tacticalRefresh，目標死亡或 holdExpired 後可重新規劃。
- 迂迴命令：holdUntilTick 是最低保持期限，不是強制中止。只有 targetDead／targetRoleChanged／terrainBlocked 才失效；保留原本持續繞行的規則。
- destination 是本 tick 經路線規劃後的目的地；不帶傷害或兵團共享 HP。

`data/formations.ts` 為純資料，包含兵種分區、單兵行列間距、小隊行距、隊列寬度與英雄起始／護衛偏移。

| 陣型        | 分區                                           | 寬度比例               |
| ----------- | ---------------------------------------------- | ---------------------- |
| standard    | 保留原部署：步兵／長槍前排、騎兵側翼、弓手後排 | 700／960，保留基準幾何 |
| shieldWall  | 長槍最前、步兵下一區、弓手後方、騎兵側翼       | 0.45                   |
| archerGuard | 長槍中央前排、步兵兩側、弓手中央後排、騎兵側翼 | 0.60                   |

比例限制主陣的小隊中心跨度；既有騎兵側翼路線仍使用原翼位。人數多時換行並壓縮小隊縱距，不減少士兵。各陣型無數值加成。

`RunState.selectedFormation` 為唯一持久選擇，預設 standard；`BattleSetup.formation` 和 `Squad.formation` 只是本場部署／slot 使用的設定。這一步只提供整備時選擇與預覽，戰鬥中顯示但不可改；動態戰術改良不提前實作。

## 事件與時間契約

每場有獨立 sessionId；每個 fact／presentation event 有唯一 eventId、sequence、tick、time、sourceId、targetId、position、type、amount。

- damage.amount = 實際 HP 損失，不含 overkill；death.amount = 1。傷害一次寫入 Store 後發布 fact，不由訂閱者再次套用。
- knockback.amount = 地形限制後的實際位移距離；impact 事件 amount=0，另附 impactId／dueTick，不能把預計傷害算成已命中。
- Gameplay facts 同步交付所有訂閱者，不限量。journal 只保留當 tick 的 facts，下一 tick 清空工作窗；統計與試驗紀錄已完整消費，與特效上限無關。
- Presentation 最多保留既有 maxEffects（100），超過 0.6 秒過期；限流不影響 HP、傷亡或結算。
- PresentationCursor 屬於 controller session，UI 重建不重建 cursor；sessionId＋sequence 避免同一個 one-shot 音效／通知再次播放。現階段沒有新增音效或能力。

固定步進仍為 20 Hz，保留原 `time += 1/hz` 浮點累積方式。scheduled impact 的 createdTick／dueTick 模擬相同累積時間，BattleEngine 到 dueTick 才解算，一次解算後移除。不同 session 的衝擊取消，不得扣血。近戰技能施法者死亡取消；已射出的箭矢保留原規則。

`TimedBattleEffect` 為後續 buff／control 契約，生效區間 `startsAtTick <= tick < expiresAtTick`，必須同 session 且 tick 有效。本步只有契約與測試，沒有新增 buff／control 玩法。直接呼叫 Combat.tick(time) 的既有單元 fixture 可使用精確時間；正式 Engine 必定傳入 simulationTick。

## 唯讀畫面

Engine 的 `view` 是 frozen getter facade，只有視覺必要欄位；不暴露 Store.hurt、Combat.useSkill、target、命令或可寫 stats。陣列、單兵 facade、stats、impact facade、事件皆不可由 renderer 改寫。

單兵 facade 在部署後只建一次，每幀讀取最新值，不每幀複製數千個士兵。LOD、camera、UI 重建不增加或移除邏輯／顯示人數。

## 存檔遷移

儲存 namespace 仍為 `tidefront.expedition.v3`；schema 從 1 升至 2，不碰 V2 namespace 或 legacy_v1。

- v1 → v2：缺 selectedFormation 補 standard；缺傷兵旗標、bonuses、傳承升級／已完成場數補安全預設；nextSoldierId 缺值依合法 roster 推導。
- 保留 roster IDs、人數、金幣、已有 wounded、傳承與合法結果，不重發獎勵。
- battle 讀檔只在記憶體回到 preparation；下次合法 action 儲存 v2。讀取本身不覆寫原檔。
- v2 必填欄位不合法、重複 ID、NaN／Infinity／負資源、損壞 JSON、未知版本：阻止覆寫原檔，以暫存模式顯示警告。
- 寫入前驗證；驗證寫入不執行 interrupted-battle recovery，不能偷偷把 battle 存成 preparation。

## 驗收與限制

- `tests/expedition-contracts.test.ts`：身份、死亡、狀態、命令、事件上限／一次性通知、唯讀投影、tick／session、陣型與存檔遷移。
- 三場 primary baseline 逐項對照第 1 步封存 JSON：完整 metrics、result、living、hero、tick，不只是比較勝敗。
- `audit:rework:step2`：八尺寸陣型、存檔、招募／tabs／開戰可點、正常遠征與 V2 回歸、試驗完整重播。輸出只寫 `artifacts/rework/step-2/`，不覆寫第 1 步。
- 兵種數值、關卡、價格、傷兵半血規則、技能數值與 AI 平衡未變。效果文字改為實際扣血而非 overkill。
- 架構驗收通過不等於遊戲變好玩；騎兵／補位／接敵體感留待第 3 步與人工試玩。

最終驗收：typecheck／lint／build通過，44個測試檔216項全部通過（130.53秒）；八尺寸瀏覽器與A/B/C完整重播通過。1000vs1000於10秒時1616存活＝1616繪製，英雄另計1；simulation平均13.78ms、render平均5.80ms，4倍速實測3.99倍。此樣本不是所有裝置／戰局的效能保證。第2步B錄影18.36秒，可解碼且三個抽樣畫面不同。
