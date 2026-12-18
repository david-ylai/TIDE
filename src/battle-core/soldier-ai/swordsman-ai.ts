import type { Point, Soldier } from "../domain";
import type { SpatialIndex } from "../spatial-index";
import type { BattleTerrain } from "../terrain";
import type { BattleRules } from "../rules";

// Swordsmen use the standard melee policy. Other roles reuse its approach
// geometry and fallback scoring when no specialist order takes precedence.
export function createMeleeTargeting(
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

  return { localMeleeTarget, meleeApproach };
}
