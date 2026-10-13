# Architecture V2

## State ownership

- `CampaignState`：跨關唯一持久狀態，包含 stageIndex、gold、selectedHeroId、armyRoster、勝敗統計、已處理 battle IDs 與 recruitment session。
- `BattleState`：單場暫態，包含 active stage snapshot、beforeBattleRoster、ArmyGroup、SoldierStore、HeroState、統計與唯一 BattleResult。
- `UIState`：目前 screen、notice、速度與顯示用狀態，不持有戰役真相。
- `PhaseMachine`：所有階段轉換與 PAUSED 的唯一來源；`BattleState.paused` 只同步反映 phase。

## Module boundaries

- `app/game-controller.ts`：協調 phase、save、battle loop、UI callbacks 與 audits。
- `army/army-roster.ts`：roster clone、total、加減與等值比較。
- `army/soldier-store.ts`：TypedArray struct-of-arrays，提供穩定 soldier ID 與 per-side/per-troop counts。
- `army/player-formation-system.ts`：維護玩家共同 anchor、兵種角色帶、英雄 slot、隊形 cohesion 與平滑切陣。
- `army/formation-system.ts`：將每個存活士兵對應到單一 slot；傷亡或切陣時只重排存活者，後排自然補位。
- `animation/attack-animation-system.ts`：建立 fixed-tick AttackEvent，更新視覺 phase，並只在 release/impact tick 發送一次 callback。
- `animation/weapon-pose-calculator.ts`：以預建 lookup table 將 normalized phase 轉成刀、矛、弓姿勢。
- `army/frontline-system.ts`：標記實際前線，依畫質 deterministic 挑選完整視覺攻擊者。
- `battle/battle-engine.ts`：依 roster/stage/hero 建立並步進單場戰鬥；zero roster 直接拒絕，不補兵。
- `battle/battle-result.ts`：一次性 finalize，建立每兵種傷亡列。
- `battle/hero-system.ts`、`hero-skill-system.ts`：英雄移動、普攻、受傷與技能 handler map。
- `campaign/campaign-manager.ts`：以 immutable 操作套用結果、開招募、招募與推進。
- `debug/count-auditor.ts`：Battle 與 Campaign 兩層數量守恆。
- `rendering/canvas-renderer.ts`：唯讀 BattleState/SoldierStore，逐名 dispatch renderer。
- `ui/*.ts`：只輸出 action callbacks，不直接改 Campaign 或 Battle。

## Battle creation

1. GameController 取得目前 stage 與 `cloneRoster(campaign.armyRoster)`。
2. BattleEngine 保存 `beforeBattleRoster` 與 immutable stage snapshot。
3. 每一兵種以 roster 數量建立 ArmyGroup，並在 SoldierStore 建立同數量士兵。
4. selected hero 由 HeroConfig 建立獨立 HeroState，不加入士兵數量。
5. 第一次 render 前執行 CountAuditor；不一致即停止該流程。

## Result transaction

```text
openingCount - survivingCount = casualties
wounded = casualties
permanentDeaths = 0
recoveredWounded = wounded
postBattleCount = openingCount
```

BattleResult 由 BattleEngine 建立一次並帶唯一 `battleId`。CampaignManager 以 `processedBattleIds` 保證 idempotency：同一結果重送不會再次發獎或扣兵。

勝利流程：保留完整 roster -> 發獎 -> RESULT -> recruitment session -> 招募 -> Campaign audit -> stageIndex + 1。

失敗流程：保留完整 roster -> 低資金補給 -> RESULT -> recruitment session -> 招募 -> Campaign audit -> retry 同一 stage。

## Rendering contract

Renderer 不修改戰鬥狀態。每幀走訪 `0..store.createdCount`，逐名繪製 alive row；Dead row 由 BattleRemainsRenderer 逐名繪製倒地殘留與我方傷兵十字，但不計入 alive renderedCount。HeroRenderer 獨立繪製英雄，避免英雄被誤算為士兵。

Unit visual 採 `UnitVisualDefinition -> SpriteAtlas/SpriteUnitRenderer -> ProceduralUnitRenderer fallback`。正式素材替換不需要修改 BattleEngine 或 SoldierStore。

## Attack event transaction

1. `prepareCombatAttack` 在 group 進入射程且 cooldown 完成時建立 immutable damage payload，不扣血。
2. `AttackAnimationSystem.schedule` 以 simulation tick 計算 release、impact、recovery tick，並把選中的 soldier IDs 寫入 AttackEvent。
3. Renderer 只讀 SoldierStore phase 與 facing 繪製姿勢。
4. Bow release callback 從 pool 取得箭矢；melee/bow impact callback 才呼叫 `resolvePreparedCombatImpact`。
5. `resolvedFlag` 與 trigger flags 防止重複命中；completed events 以 in-place compaction 回收。

畫質與 LOD 不參與 damage payload。中、高畫質可暫時提升正在攻擊的前線士兵 visual LOD，但不建立或刪除 SoldierStore row。

## Persistence

Save schema 為 v4。SaveStore 可注入 storage 以測試正常、缺失與損壞存檔；v2／v3 migration 保留既有 roster，並將舊式 victoryBattleId 招募 session 轉為含 sourceBattleId 與 outcome 的結構。
