import type { Point, Soldier } from "../domain";
import type { SpatialIndex } from "../spatial-index";
import type { BattleTerrain } from "../terrain";
import type { LineOrder } from "../contact-line";
import { probe } from "./pursuit-recovery";

const gap = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

// A frontage placeholder can coexist with an active march. Never release
// a real reserve command, a reserved attack lane or a local contact.
export function continueMarch(u: Soldier, line: LineOrder, marching: boolean,
  nearby: () => boolean, clear: (p: Point) => boolean, opponents: number): Point | undefined {
  // Leave small remnants to pursuit. Let a new order settle for six
  // steps, but avoid holding an armed rider or one already idle for four.
  const idle = u.mountedTurn?.recovery?.idle ?? 0;
  if (opponents < 4 || !marching || !u.chargeGoal || line.role !== "reserve" || line.forward || line.reservation ||
      line.maneuver || line.approachTarget !== undefined ||
      (line.stage !== "engage" && line.stage !== "breakthrough") ||
      (!u.chargeArmed && (!idle || (idle < 4 && (u.mountedTurn?.orderTicks ?? 0) < 6))) || nearby()) return;
  const bearing = Math.atan2(u.chargeGoal.x - u.x, u.y - u.chargeGoal.y);
  return probe(u, bearing, clear, false)?.point;
}

// Estimate only an already committed, earlier infantry blow. This is a
// targeting hint, never an impact, damage reservation or cooldown refund.
export function earlierStrike(u: Soldier, ally: Soldier, target: Soldier, time: number, dt: number,
  terrain: BattleTerrain): boolean {
  // Different timestamps can resolve on the same simulation step.
  return ally.kind === "infantry" && !ally.hero && ally.team === u.team && ally.hp > 0 &&
    ally.attackAt >= 0 && ally.attackTarget === target.id &&
    Math.ceil((ally.attackAt - time) / dt) < Math.ceil(u.stats.windup / dt) &&
    gap(ally, target) <= terrain.attackRange(ally) + target.stats.radius &&
    terrain.canAttack(ally, target, false) &&
    ally.stats.damage * (1 - target.stats.armor) * (1 - (terrain.sample(target.x, target.y).cover ?? 0)) >= target.hp;
}

export function adjacentArcher(u: Soldier, target: Soldier, time: number, dt: number, reach: number,
  terrain: BattleTerrain, index: SpatialIndex, lethal: ReadonlySet<number> | undefined,
  approach: (v: Soldier) => Point, clear: (p: Point) => boolean) {
  if (!u.mountedTurn?.recovery || u.chargeArmed || time < u.cooldown ||
      target.kind !== "archer" || target.hero || target.garrison || target.hp >= target.stats.hp / 2 ||
      target.squad !== u.mountedTurn.squad || target.team === u.team || target.hp <= 0) return;
  const r = u.stats.radius;
  if (!index.nearby(target.x, target.y, 6 * r, u.team).some(ally => earlierStrike(u, ally, target, time, dt, terrain))) return;

  // Only move a short distance to an unclaimed opponent on the same front.
  let best: { foe: Soldier; point: Point; distance: number } | undefined;
  for (const v of index.nearby(u.x, u.y, reach + r, target.team)) {
    if (v.squad !== target.squad || v.kind !== "archer" || v.hp <= target.hp || v.hero || v.garrison ||
        index.targetClaims(v.id) || lethal?.has(v.id) || !terrain.canAttack(u, v, false)) continue;
    const distance = gap(u, v);
    if (distance > reach + v.stats.radius + r || (best && (distance > best.distance ||
        (distance === best.distance && v.id >= best.foe.id)))) continue;
    const point = approach(v);
    if (clear(point)) best = { foe: v, point, distance };
  }
  return best;
}
