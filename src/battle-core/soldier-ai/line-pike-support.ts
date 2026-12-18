import type { Point, Soldier } from "../domain";
import type { BattleTerrain } from "../terrain";
import type { SpatialIndex } from "../spatial-index";
import { bodyPathClear, forwardOf, segmentDistance } from "../contact-space";
import { legalThrust, type MeleeBehavior } from "../melee-behavior";

export interface PikePocket {
  point: Point;
  approach?: Point;
  guard: Soldier;
}

/** Physical pockets, not extra weapon reach. A support thrust must have a live screen
 * in the segment and a body-sized approach that does not cross any soldier. */
export function pikePocket(pike: Soldier, guard: Soldier, forward: Point, index: SpatialIndex,
  terrain: BattleTerrain, claimed: readonly Point[], style?: MeleeBehavior, soft?: number): PikePocket | undefined {
  const range = terrain.attackRange(pike);
  const spacing = guard.stats.radius + pike.stats.radius + 0.6;
  const side = { x: -forward.y, y: forward.x };
  const project = (setback: number, lateral: number) => ({
    x: guard.x - forward.x * setback + side.x * lateral, y: guard.y - forward.y * setback + side.y * lateral,
  });
  const sign = Math.sign((pike.x - guard.x) * side.x + (pike.y - guard.y) * side.y) || 1;
  const clear = (from: Point, to: Point) =>
    terrain.canMove(from, to, pike.stats.radius) && bodyPathClear(pike, to, index, true, from, from === pike,
      soft, style ? terrain.opposingPathScale : undefined, terrain.friendlyRadius);
  for (const [setback, offset] of [[spacing, 0], [spacing, sign * guard.stats.radius], [spacing, -sign * guard.stats.radius],
    [spacing + guard.stats.radius * 1.6, 0]]) {
    const point = project(setback, offset);
    if (claimed.some(p => Math.hypot(point.x - p.x, point.y - p.y) < pike.stats.radius * 2 + 0.5) ||
        !terrain.isFree(point, pike.stats.radius)) continue;
    const opponent = index.nearby(point.x, point.y, range, pike.team === 0 ? 1 : 0).some(enemy =>
      enemy.hp > 0 && forwardOf(point, enemy, forward) &&
      Math.hypot(point.x - enemy.x, point.y - enemy.y) <= range + enemy.stats.radius - 0.5 &&
      forwardOf(guard, enemy, forward) && segmentDistance(point, enemy, guard) < guard.stats.radius &&
      terrain.canAttack(point, enemy, false) && legalThrust(style, pike, enemy, index, point));
    if (!opponent) continue;
    if (clear(pike, point)) return { point, guard };
    for (const lateral of [sign, -sign]) {
      const approach = project(setback, offset + lateral * spacing * 2);
      if (clear(pike, approach) && clear(approach, point)) return { point, guard, approach };
    }
  }
  return undefined;
}
