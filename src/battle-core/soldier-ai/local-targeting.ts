import { createMeleeTargeting } from "./swordsman-ai";
import type { Soldier } from "../domain";
import type { SpatialIndex } from "../spatial-index";
import type { BattleTerrain } from "../terrain";
import type { BattleRules } from "../rules";

export function createLocalTargeting(
  rules: BattleRules,
) {
  const { localMeleeTarget, meleeApproach } = createMeleeTargeting(rules);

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
