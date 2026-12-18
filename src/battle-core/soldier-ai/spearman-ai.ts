import type { Point, Soldier } from "../domain";
import type { BattleTerrain } from "../terrain";
import type { SpatialIndex } from "../spatial-index";
import type { BattleRules } from "../rules";
import type { createCharge } from "../charge";

export function createSpearmanAI(rules: BattleRules, { canCharge }: ReturnType<typeof createCharge>) {
  const B = rules.balance;
  const reach = B.chargeRunup + B.pikeStopDistance;
  return function preparePike(unit: Soldier, terrain: BattleTerrain, index: SpatialIndex, time: number): boolean {
    const gap = (v: Soldier) => Math.hypot(v.x-unit.x, v.y-unit.y);
    const rider = index.nearby(unit.x, unit.y, reach, unit.team === 0 ? 1 : 0).filter(v => {
      if (!canCharge(v,time,terrain) && !v.followThrough) return false;
      const x=v.x-unit.x, y=v.y-unit.y, d=gap(v);
      return d>0 && d<=reach && (x*Math.sin(unit.heading)-y*Math.cos(unit.heading))>d*B.pikeFrontalDot &&
        (y*Math.cos(v.heading)-x*Math.sin(v.heading))>=d*rules.charge.frontalDot && terrain.canAttack(unit,v,false);
    }).sort((a,b) => gap(a)-gap(b) || a.id-b.id)[0];
    if (!rider) return false;
    unit.preparingPike = true;
    unit.facing = Math.atan2(rider.x-unit.x, unit.y-rider.y);
    index.changeTarget(unit,rider.id);
    unit.stuck = undefined;
    return true;
  };
}

// Reserve the closest live screens in front of the pike, with stable tie-breaking.
export function nearbyShields(u: Soldier, index: SpatialIndex, radius: number, forward: Point,
  ready: ReadonlySet<number>, ai?: BattleRules["soldierAI"]) {
  const dot = (a: Point, b: Point) => a.x*b.x + a.y*b.y;
  const distance = (a: Point, b: Point) => Math.hypot(a.x-b.x,a.y-b.y);
  return index.nearby(u.x, u.y, radius * 9, u.team)
    .filter(ally => ally.squad !== u.squad && ally.meleeStyle === "shield" &&
      (ready.has(ally.id) || ai?.coordination && ally.hp > 0) &&
      dot(ally, forward) > dot(u, forward) + radius * .5)
    .sort((a, b) => distance(u, a) - distance(u, b) || a.id - b.id).slice(0, 4);
}
