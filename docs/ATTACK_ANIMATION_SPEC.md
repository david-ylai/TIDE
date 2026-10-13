# Task 02A 攻擊動畫規格

## 目標與邊界

Task 02A 讓每名實際士兵依自己的 TypedArray 動畫狀態繪製武器動作。戰鬥仍由 `ArmyGroup` 計算，`SoldierStore` 仍是一人一筆資料，Renderer 不結算傷害，也不為士兵建立 DOM、timer 或 `requestAnimationFrame`。

## 共用時間軸

- 動畫時間來源是 `BattleState.simulationTick`，固定為 `balance.simulationHz`。
- `AttackAnimationSystem` 建立 `AttackEvent`，記錄 start、release、impact 與 recovery end tick。
- 每名被挑選的視覺攻擊者只保存 TypedArray 欄位：state、start tick、duration、phase、variant、facing、target 與一次性事件旗標。
- Renderer 只把 normalized phase 轉成姿勢；低 LOD 仍讀同一 phase，因此不會改變命中時點或戰鬥結果。

## 刀劍

總長 `0.92 秒`，impact phase `0.43`。

| Phase | 範圍 | 程式化姿勢 |
|---|---:|---|
| READY | 起始 | 身體穩定，劍在前側待命。 |
| WINDUP | 0.00 至 0.30 | 手臂與劍向後上方蓄力。 |
| STRIKE | 0.30 至 0.43 | 劍沿弧線快速掃向目標。 |
| IMPACT | 0.43 附近 | 劍尖跨過命中弧，事件在固定 tick 結算。 |
| FOLLOW_THROUGH | 0.43 至 0.64 | 劍與身體延續揮砍方向。 |
| RECOVERY | 0.64 至 1.00 | 收劍回到待命位置。 |

刀劍有三個 deterministic variant，只改起手角度與弧線，不改 impact tick。LOD 0/1 可顯示護手與白色軌跡，LOD 2 至 4 逐步簡化肢體，但仍保留揮砍方向。

## 長矛

總長 `0.80 秒`，impact phase `0.41`。

| Phase | 範圍 | 程式化姿勢 |
|---|---:|---|
| READY | 起始 | 盾在身前，長矛維持前向。 |
| RETRACT | 0.00 至 0.28 | 長矛沿自身軸線向後收。 |
| THRUST | 0.28 至 0.41 | 矛尖快速直線前刺。 |
| IMPACT | 0.41 附近 | 矛尖到達最前方並在固定 tick 結算。 |
| HOLD | 0.41 至 0.60 | 短暫保持伸長，形成前排壓迫。 |
| RETURN | 0.60 至 1.00 | 長矛拉回，盾牌仍留在前方。 |

長矛與刀劍使用不同 lookup pose。盾牌不跟著刺擊消失；LOD 0/1 顯示矛頭與盾緣，LOD 2 至 4 保留盾色塊和直刺線條。

## 弓箭

總長 `1.28 秒`，release phase `0.66`，預設飛行 `0.36 秒`，damage impact phase 約 `0.94`。

| Phase | 範圍 | 程式化姿勢 |
|---|---:|---|
| READY | 起始 | 弓保持低位。 |
| RAISE_BOW | 0.00 至 0.24 | 弓與持弓手抬起。 |
| DRAW | 0.24 至 0.50 | 弓弦向後拉，箭保持上弦。 |
| AIM | 0.50 至 0.66 | 滿弓短暫瞄準。 |
| RELEASE | 0.66 至 0.72 | 弓弦回彈，同一 release tick 生成 pooled projectile。 |
| RECOVERY | 0.72 至 1.00 | 放低弓並準備下一次射擊。 |

箭矢由 release tick 生成，沿拋物線插值飛行，在 impact tick 才結算傷害。phase offset 造成小幅自然齊射差，但同步閘門不允許視覺越過 release/impact tick。

## 關節與武器座標

程式化角色以頭、軀幹、雙腿、持武器手與武器端點組成。`WeaponPose` 提供 body lean/lift、hand、weapon butt/tip、bow draw、nocked 與 trail 欄位。所有座標相對於士兵中心與 anchor，不與世界座標或圖片尺寸綁死。

## 前線與後排

- `FrontlineSystem` 依陣營方向與最前方 Y 計算前線旗標。
- 近戰只從前線候選者中 deterministic 抽樣完整攻擊者；弓兵從存活射手抽樣。
- 中畫質在 800 對 800 時，全軍基礎 LOD 3，被選中的攻擊者暫升 LOD 1。
- 高畫質全軍基礎 LOD 2，被選中的攻擊者暫升 LOD 1。
- 低畫質不升級 LOD，但 LOD 4 仍繪製刀、矛、弓的動作語意。
- 後排維持 idle、marching、ready 或補位，不會為了表演而偽造攻擊。

## LOD 差異

| LOD | 表現 |
|---:|---|
| 0 | 完整頭身、四肢、武器細節、盾緣、弓弦、可用軌跡與陰影。 |
| 1 | 簡化肢體與武器細節，保留完整攻擊 phase。 |
| 2 | 微型身體與 compact weapon，保留砍、刺、拉弓輪廓。 |
| 3 | 極簡人形與短武器線，保留方向和 phase。 |
| 4 | 像素輪廓與最低成本武器提示，不減少士兵數量。 |

## 英雄原則

英雄仍沿用 Task 01/02 的職業、技能與戰鬥數值。戰士普攻讀刀劍姿勢，弓箭手讀弓姿勢，法師保留施法脈衝。英雄傷害也依固定 tick action target 結算；Task 02A 未改英雄平衡。
