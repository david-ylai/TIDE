# Task 02A 武器命中時序

## 固定 tick 原則

攻擊開始時先由 `CombatResolution.prepareCombatAttack` 固定 damage payload 與 deterministic seed，但不立即扣血。`AttackAnimationSystem` 依 `simulationTick` 觸發 release/impact callback；只有 impact callback 可以呼叫 `resolvePreparedCombatImpact`。`resolvedFlag` 與 `projectileTriggered` 保證一次性。

## 刀劍

```mermaid
sequenceDiagram
  participant B as BattleEngine
  participant A as AttackAnimationSystem
  participant R as Renderer
  participant C as CombatResolution
  B->>A: Attack Start + payload
  A-->>R: Windup
  A-->>R: Strike
  A->>C: Impact tick
  C->>C: Damage Resolution
  C-->>R: Hit Reaction / Dying
  A-->>R: Follow-through + Recovery
```

`0.92 秒 x simulationHz` 取得 duration ticks，impact 位於 phase `0.43`。在 impact tick 前，視覺 phase 被限制在 impact phase 之前；tick 到達後才允許跨過命中姿勢。

## 長矛

```mermaid
sequenceDiagram
  participant A as AttackAnimationSystem
  participant R as Renderer
  participant C as CombatResolution
  A-->>R: Retract
  A-->>R: Thrust
  A->>C: Impact tick
  C->>C: Damage Resolution
  C-->>R: Hit Reaction / Dying
  A-->>R: Hold
  A-->>R: Return
```

長矛總長 `0.80 秒`，impact phase `0.41`。hold 發生在傷害之後，不會重複命中。

## 弓箭

```mermaid
sequenceDiagram
  participant A as AttackAnimationSystem
  participant R as Renderer
  participant P as ProjectilePool
  participant C as CombatResolution
  A-->>R: Raise
  A-->>R: Draw
  A-->>R: Aim
  A->>P: Release tick / Projectile Spawn
  P-->>R: Flight arc
  A->>C: Projectile impact tick
  C->>C: Damage Resolution
  C-->>R: Hit Reaction / Dying
  A-->>R: Recovery
```

release 位於 phase `0.66`，飛行時間預設 `0.36 秒`。箭矢視覺可受畫質 cap 淘汰，但 AttackEvent 仍在 impact tick 正常結算；LOD 與粒子不參與傷害。

## 暫停與倍速

- 暫停時 FixedTimestep 不呼叫 `BattleEngine.step`，simulation tick、phase、release、impact、傷害與技能冷卻全部停止。
- 2x/4x 只讓相同固定步長執行更多 tick，不改事件順序，也不會跨過未處理的 impact。
- 自動測試驗證 1x/2x/4x 最終 impact 數一致、pause 期間狀態不變、release/impact 各只觸發一次。
