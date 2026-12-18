import type { Soldier } from "../domain";
import type { BattleTerrain } from "../terrain";
import type { SpatialIndex } from "../spatial-index";
import type { BattleRules } from "../rules";
import type { createLocalTargeting } from "./local-targeting";
import { behaviorOf, legalThrust } from "../melee-behavior";

export function createArcherAI(rules: BattleRules, { canStrike }: ReturnType<typeof createLocalTargeting>) {
  const radius = Math.max(...Object.values(rules.unitProfiles)
    .filter(stats => stats.range < rules.unitProfiles.archer.range)
    .map(stats => stats.range)) + rules.balance.collisionBroadphaseRadius;

  // Check only when the next shot is ready. Never cancel a committed shot.
  return function defend(unit: Soldier, terrain: BattleTerrain, index: SpatialIndex, time: number): boolean {
    if (time < unit.cooldown) return false;
    const aimed = (v: Soldier) => Number(v.attackAt >= 0 && v.attackTarget === unit.id);
    const gap = (v: Soldier) => Math.hypot(v.x-unit.x, v.y-unit.y);
    const threat = index.nearby(unit.x, unit.y, radius, unit.team === 0 ? 1 : 0)
      .filter(v => v.kind !== "archer" && canStrike(v,unit,terrain) && canStrike(unit,v,terrain) &&
        legalThrust(behaviorOf(rules,v),v,unit,index))
      .sort((a,b) => aimed(b)-aimed(a) || Number(b.id===unit.target)-Number(a.id===unit.target) ||
        gap(a)-gap(b) || a.id-b.id)[0];
    if (!threat) return false;
    index.changeTarget(unit, threat.id);
    unit.facing = Math.atan2(threat.x-unit.x, unit.y-threat.y);
    unit.stuck = unit.avoidance = undefined;
    return true;
  };
}
