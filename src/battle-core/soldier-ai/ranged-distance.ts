import type { Point, Soldier } from "../domain";
import type { SpatialIndex } from "../spatial-index";
import type { SoldierStore } from "../soldier-store";
import type { BattleRules } from "../rules";

export function createRangedDistance(
  rules: BattleRules,
) {
  const { ai: A, balance: B } = rules;

  function rangedRanges(unit: Soldier, terrainRange: number) {
    const maximumAttackRange = unit.stats.range * terrainRange;
    return {
      maximumAttackRange,
      preferredRange: maximumAttackRange * A.archer.preferredRangeRatio,
      minimumSafeRange: Math.min(
        A.archer.minimumSafeRange,
        maximumAttackRange * A.archer.preferredRangeRatio,
      ),
      resumeFireRange: Math.min(
        A.archer.resumeFireRange,
        maximumAttackRange * A.archer.preferredRangeRatio,
      ),
    };
  }

  /** The same retreat episode survives small distance changes and never cancels a released arrow. */
  function rangedRetreat(
    unit: Soldier,
    slot: Point,
    index: SpatialIndex,
    store: SoldierStore,
    time: number,
    terrainRange: number,
  ): Point | undefined {
    const ranges = rangedRanges(unit, terrainRange),
      rule = A.archer;
    const state = (unit.ranged ??= {
      mode: "firing",
      until: 0,
      checkAt: 0,
      threat: -1,
      x: unit.x,
      y: unit.y,
      progressAt: time,
    });
    if (
      time >= state.checkAt ||
      (state.threat >= 0 && (store.get(state.threat)?.hp ?? 0) <= 0)
    ) {
      let distance = Infinity;
      state.threat = -1;
      for (const candidate of index.nearby(
        unit.x,
        unit.y,
        ranges.resumeFireRange,
        unit.team === 0 ? 1 : 0,
      )) {
        if (candidate.hp <= 0 || candidate.kind === "archer") continue;
        const d = Math.hypot(candidate.x - unit.x, candidate.y - unit.y);
        if (
          d <= ranges.resumeFireRange &&
          (d < distance || (d === distance && candidate.id < state.threat))
        ) {
          distance = d;
          state.threat = candidate.id;
        }
      }
      state.checkAt = time + rule.decisionInterval;
    }
    const threat = store.get(state.threat);
    const distance =
      threat && threat.hp > 0
        ? Math.hypot(unit.x - threat.x, unit.y - threat.y)
        : Infinity;
    if (
      state.mode === "firing" &&
      time >= state.until &&
      distance < ranges.minimumSafeRange &&
      Math.hypot(unit.x - slot.x, unit.y - slot.y) < rule.maxRetreat
    ) {
      state.mode = "retreating";
      state.until = time + rule.switchCooldown;
      state.x = unit.x;
      state.y = unit.y;
      state.progressAt = time;
      unit.attackAt = -1;
      unit.attackTarget = -1;
      unit.attackStarted = -1;
      unit.avoidance = undefined;
    }
    if (state.mode !== "retreating")
      return distance <
        (time < state.until ? ranges.resumeFireRange : ranges.minimumSafeRange)
        ? unit
        : undefined;
    if (Math.hypot(unit.x - state.x, unit.y - state.y) >= B.stuckProgress) {
      state.x = unit.x;
      state.y = unit.y;
      state.progressAt = time;
    }
    const blocked = time - state.progressAt >= rule.blockedSeconds;
    if (
      time >= state.until &&
      (distance >= ranges.resumeFireRange ||
        blocked ||
        Math.hypot(unit.x - slot.x, unit.y - slot.y) >= rule.maxRetreat)
    ) {
      state.mode = "firing";
      state.until = time + (blocked ? rule.retrySeconds : rule.switchCooldown);
      unit.avoidance = undefined;
      return distance < ranges.minimumSafeRange ? unit : undefined;
    }
    const direction = unit.team === 0 ? 1 : -1;
    const dx = threat ? (unit.x - threat.x) / (distance || 1) : 0;
    const dy = threat ? (unit.y - threat.y) / (distance || 1) : direction;
    return {
      x: unit.x + dx * B.steeringLookahead,
      y: unit.y + (dy + direction * rule.rearBias) * B.steeringLookahead,
    };
  }

  return { rangedRanges, rangedRetreat };
}
