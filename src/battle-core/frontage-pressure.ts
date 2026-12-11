import type { Point, Soldier } from "./domain";
import type { SpatialIndex } from "./spatial-index";
import type { BattleTerrain } from "./terrain";
import { bodyPathClear } from "./contact-space";
import { frontageDistance as distance, projection as dot } from "./frontage-windows";

interface Claim { point: Point; radius: number }
export interface PressureRoute {
  readonly advance: Point;
  readonly space: Point;
  readonly direction: number;
  readonly wing?: -1 | 1;
}

export function pressureLegClear(unit: Soldier, from: Point, to: Point, terrain: BattleTerrain,
  index: SpatialIndex, soft: number, leaving = true): boolean {
  return terrain.canMove(from, to, unit.stats.radius) && bodyPathClear(unit, to, index, true, from, leaving, soft);
}

/** Scout a local forward field, not a route to a weapon slot. A side step is only
 * useful if a legal next leg leads farther toward the live front. */
export function scoutPressure(unit: Soldier, foes: readonly Soldier[], forward: Point, side: Point,
  accepts: (point: Point) => boolean, reserved: readonly Claim[], terrain: BattleTerrain, index: SpatialIndex,
  soft: number, previousDirection = 0, opening?: Point, shoulder?: { left: number; right: number }): PressureRoute | undefined {
  if (!foes.length) return;
  const stride = unit.stats.radius * 1.65;
  const target = foes.reduce((best, foe) => distance(unit, foe) < distance(unit, best) ? foe : best);
  const initialGap = distance(unit, target);
  const offsetFromOpening = opening ? Math.abs(dot(unit, side) - dot(opening, side)) : 0;
  const claimed = (point: Point) =>
    reserved.some(c => distance(c.point, point) < (c.radius + unit.stats.radius) * soft + .2);
  const open = (from: Point, point: Point, leaving: boolean) => accepts(point) &&
    (!leaving || !claimed(point)) && pressureLegClear(unit, from, point, terrain, index, soft, leaving);
  const offsets = [[0, 1], [-1, 1], [1, 1], [-1, 0], [1, 0]] as const;
  const queue = [{ x: 0, y: 0, point: unit as Point, first: unit as Point, direction: 0, cost: 0 }];
  const visited = new Set<number>([0]);
  let best: PressureRoute | undefined, bestScore = 0;
  const startingSide = dot(unit, side);
  for (let i = 0; i < queue.length; i++) {
    const cell = queue[i];
    for (const [sx, sy] of offsets) {
      const x = cell.x + sx, y = cell.y + sy;
      const key = y * 16 + x;
      if (y > 4 || Math.abs(x) > 4 || visited.has(key)) continue;
      const point = {
        x: unit.x + stride * (x * side.x + y * forward.x),
        y: unit.y + stride * (x * side.y + y * forward.y),
      };
      if (!open(cell.point, point, i === 0)) continue;
      visited.add(key);
      const first = i === 0 ? point : cell.first;
      const direction = i === 0 ? sx : cell.direction;
      const cost = cell.cost + (sx && sy ? Math.SQRT2 : 1);
      queue.push({ x, y, point, first, direction, cost });
      if ((!shoulder && y === 0) || claimed(point)) continue;
      const approach = Math.max(-stride, initialGap - distance(point, target));
      const firstSide = direction || Math.sign(dot({ x: point.x - unit.x, y: point.y - unit.y }, side));
      const continuity = previousDirection && firstSide ? (firstSide === previousDirection ? .9 : -.9) : 0;
      const flow = opening ? (offsetFromOpening - Math.abs(dot(point, side) - dot(opening, side))) / stride : 0;
      let score = y * (opening ? 1.50 : 1.22) + approach / stride * .46 - cost * .57 + continuity + flow * .36;
      let wing: -1 | 1 | undefined;
      if (shoulder) {
        const lateral = dot(point, side);
        const left = shoulder.left - unit.stats.radius, right = shoulder.right + unit.stats.radius;
        score = 0;
        for (const [sign, edge] of [[-1, left], [1, right]] as const) {
          const startGap = Math.max(0, sign * (edge - startingSide)) / stride;
          const gap = Math.max(0, sign * (edge - lateral)) / stride;
          const outward = startGap - gap, outside = gap < .15;
          if (gap > startGap || (!outside && (outward < .65 || y === 0 && outward < 1.8)) ||
              (outside && y === 0 && outward < .65)) continue;
          const value = (outside ? 2 + y * 1.50 : y * .40) + outward * .9 - cost * .38 +
            (previousDirection === sign ? .85 : 0) - startGap * .22;
          if (value > score) { score = value; wing = sign; }
        }
      }
      if (score <= bestScore) continue;
      bestScore = score;
      best = { advance: first, space: point, direction: wing ?? firstSide, ...(wing ? { wing } : {}) };
    }
  }
  return best;
}
