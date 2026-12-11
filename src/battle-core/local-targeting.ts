import type { Point, Soldier } from "./domain";
import type { SpatialIndex } from "./spatial-index";
import type { BattleTerrain } from "./terrain";
import type { BattleRules } from "./rules";

export function createLocalTargeting(
  rules: BattleRules,
) {
  const { balance: B, ai: A } = rules;

  /** Score only the existing local query; nearby contact and committed swings take precedence in movement. */
  function localMeleeTarget(
    unit: Soldier,
    slot: Point,
    index: SpatialIndex,
    terrain: BattleTerrain,
  ): Soldier | undefined {
    let best: Soldier | undefined,
      score = Infinity;
    for (const other of index.nearby(
      unit.x,
      unit.y,
      B.localEngage,
      unit.team === 0 ? 1 : 0,
    )) {
      if (other.hp <= 0) continue;
      const dx = other.x - unit.x,
        dy = other.y - unit.y,
        d = Math.hypot(dx, dy);
      if (
        d > B.localEngage ||
        Math.hypot(other.x - slot.x, other.y - slot.y) > B.slotLeash
      )
        continue;
      const path = terrain.waypoint(unit, other, unit.stats.radius);
      const behind = dy * (unit.team === 0 ? 1 : -1) > unit.stats.radius;
      const cost =
        d +
        Math.max(
          0,
          index.targetClaims(other.id) - (unit.target === other.id ? 1 : 0),
        ) *
          A.targetClaimPenalty +
        (behind ? A.targetBehindPenalty : 0) +
        Math.abs(other.x - slot.x) * A.targetLanePenalty +
        Math.hypot(path.x - other.x, path.y - other.y);
      if (cost < score || (cost === score && other.id < (best?.id ?? Infinity))) {
        best = other;
        score = cost;
      }
    }
    return best;
  }

  function meleeApproach(
    unit: Soldier,
    target: Soldier,
    range: number,
  ): Point {
    const dx = unit.x - target.x,
      dy = unit.y - target.y,
      d = Math.hypot(dx, dy) || 1;
    const hold = Math.max(
      unit.stats.radius + target.stats.radius,
      range + target.stats.radius - A.meleeStopInset,
    );
    return { x: target.x + (dx / d) * hold, y: target.y + (dy / d) * hold };
  }

  function canStrike(unit: Soldier, target: Soldier, terrain: BattleTerrain, range = terrain.attackRange(unit)): boolean {
    return target.team !== unit.team && target.hp > 0 &&
      Math.hypot(unit.x - target.x, unit.y - target.y) <= range + target.stats.radius &&
      terrain.canAttack(unit, target, unit.kind === "archer");
  }

  function nearestAttackTarget(unit: Soldier, terrain: BattleTerrain, index: SpatialIndex, range: number,
    valid?: (target: Soldier) => boolean): Soldier | undefined {
    // RBush indexes the target disc's bounds. Narrow phase uses the true hit radius.
    let best: Soldier | undefined, distance = Infinity;
    for (const candidate of index.nearby(unit.x, unit.y, range, unit.team === 0 ? 1 : 0)) {
      if (candidate.hp <= 0 || (valid && !valid(candidate))) continue;
      const d = Math.hypot(candidate.x - unit.x, candidate.y - unit.y);
      if (d > range + candidate.stats.radius || d > distance ||
          (d === distance && best && best.id < candidate.id) ||
          !terrain.canAttack(unit, candidate, unit.kind === "archer")) continue;
      best = candidate;
      distance = d;
    }
    return best;
  }

  return { localMeleeTarget, meleeApproach, canStrike, nearestAttackTarget };
}
