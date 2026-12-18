import type { Soldier } from "../domain";
import type { SoldierStore } from "../soldier-store";
import type { BattleTerrain } from "../terrain";
import type { SpatialIndex } from "../spatial-index";
import type { createLocalTargeting } from "./local-targeting";

export function createShieldAI({ nearestAttackTarget }: ReturnType<typeof createLocalTargeting>) {
  return function holdScreen(unit: Soldier, store: SoldierStore, terrain: BattleTerrain, index: SpatialIndex): boolean {
    const previous = store.get(unit.target);
    if (previous && previous.hp <= 0) unit.screenLost = true;
    if (!unit.screenLost) return false;
    const reach = terrain.attackRange(unit);
    const enemy = nearestAttackTarget(unit,terrain,index,reach);
    const pinned = index.nearby(unit.x,unit.y,reach*2,unit.team).some(v =>
      v !== unit && v.hp > 0 && v.meleeStyle === "shield" && v.squad === unit.squad &&
      Math.hypot(v.x-unit.x,v.y-unit.y) <= reach*2 && v.attackAt >= 0 && (store.get(v.attackTarget)?.hp ?? 0) > 0);
    if (!enemy && !pinned) {
      unit.screenLost = false;
      return false;
    }
    index.changeTarget(unit,enemy?.id ?? -1);
    if (enemy) {
      unit.screenLost = false;
      unit.facing = Math.atan2(enemy.x-unit.x,unit.y-enemy.y);
    }
    unit.stuck = undefined;
    return true;
  };
}
