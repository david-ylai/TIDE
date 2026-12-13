import type { Point, Soldier } from "./domain";
import type { BattleTerrain } from "./terrain";
import type { SpatialIndex } from "./spatial-index";
import { bodyPathClear } from "./contact-space";

export const frontageDistance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
export const projection = (a: Point, axis: Point) => a.x * axis.x + a.y * axis.y;

interface Window {
  readonly point: Point;
  readonly target: Soldier;
}

const angles = Array.from({ length: 17 }, (_, i) => (i - 8) * Math.PI / 16);
const shoulderAngles = Array.from({ length: 21 }, (_, i) => (i - 10) * Math.PI / 16);

/** Sample the usable weapon annulus of actual targets rather than deployment rows. */
export function attackWindows(radius: number, range: number, enemy: readonly Soldier[], forward: Point,
  acceptsZone: (p: Point) => boolean, terrain: BattleTerrain, index: SpatialIndex, soft: number,
  alongEdge = false, friendlyRadius = radius): Window[] {
  const side = { x: -forward.y, y: forward.x };
  const windows: Window[] = [];
  const seen = new Set<string>();
  const enemyScale = terrain.opposingPathScale;
  for (const target of enemy) {
    const min = (radius + target.stats.radius) * enemyScale + 0.7, max = range + target.stats.radius - 1;
    if (min > max) continue;
    for (const d of [min, Math.min(max, min + radius * 1.7), max]) {
      for (const a of alongEdge ? shoulderAngles : angles) {
        const point = { x: target.x - forward.x * d * Math.cos(a) + side.x * d * Math.sin(a),
          y: target.y - forward.y * d * Math.cos(a) + side.y * d * Math.sin(a) };
        const key = `${Math.round(point.x / 2)}:${Math.round(point.y / 2)}`;
        if (seen.has(key) || !acceptsZone(point) || !terrain.isFree(point, radius) ||
            !terrain.canAttack(point, target, false) || !clearPosition(point, radius, friendlyRadius, index,
              target.team === 0 ? 1 : 0, soft, terrain)) continue;
        seen.add(key);
        windows.push({ point, target });
      }
    }
  }
  return windows;
}

function clearPosition(point: Point, radius: number, friendlyRadius: number, index: SpatialIndex,
  ally: 0 | 1, soft: number, terrain: BattleTerrain, ignore?: number): boolean {
  return ([0, 1] as const).every(team => index.nearby(point.x, point.y, radius, team)
    .every(u => u.hp <= 0 || u.id === ignore ||
      frontageDistance(u, point) >= (team === ally ? (friendlyRadius + terrain.friendlyRadius(u)) * soft :
        (radius + u.stats.radius) * terrain.opposingPathScale) + 0.15));
}

export interface WindowRoute {
  readonly advance: Point;
  readonly space: Point;
  readonly target: number;
}

/** Try all direct windows first, then a bounded, shared-radius neighborhood search.
 * An empty result distinguishes unavailable space from blocked access by the caller. */
export function reachWindow(unit: Soldier, windows: readonly Window[], reserved: readonly { point: Point; radius: number }[],
  terrain: BattleTerrain, index: SpatialIndex, geometry: (p: Point) => boolean, soft: number, previous?: Point,
  directOnly = false, maxApproach = 82): WindowRoute | undefined {
  const range = terrain.attackRange(unit);
  const clear = (from: Point, to: Point, leaving = false) => terrain.canMove(from, to, unit.stats.radius) &&
    bodyPathClear(unit, to, index, false, from, leaving, soft, terrain.opposingPathScale, terrain.friendlyRadius);
  const friendlyRadius = terrain.friendlyRadius(unit);
  const cost = (p: Point) => frontageDistance(unit, p) + (previous ? Math.min(5, frontageDistance(previous, p) * .4) : 0);
  const available = windows.filter(({ point, target }) => frontageDistance(point, target) <= range + target.stats.radius &&
    frontageDistance(unit, point) <= maxApproach && !reserved.some(r => frontageDistance(r.point, point) < (r.radius + friendlyRadius) * soft + 0.3))
    .sort((a, b) => cost(a.point) - cost(b.point) || a.target.id - b.target.id);
  for (const w of available) if (clear(unit, w.point, true)) return { advance: w.point, space: w.point, target: w.target.id };
  if (directOnly || !available.length) return undefined;
  const stride = unit.stats.radius * 2.1;
  const offsets = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]];
  const queue = [{ point: { x: unit.x, y: unit.y }, x: 0, y: 0, first: unit as Point }];
  const visited = new Set(["0:0"]);
  const nearestWindow = (p: Point) => available.reduce((best, w) =>
    frontageDistance(p, w.point) < frontageDistance(p, best.point) ? w : best, available[0]);
  const initialGap = frontageDistance(unit, nearestWindow(unit).point);
  let follow: WindowRoute | undefined, bestGap = initialGap - stride * 1.5;
  for (let i = 0; i < queue.length; i++) {
    const cell = queue[i];
    if (i > 0) {
      const match = available.find(w => frontageDistance(cell.point, w.point) < stride * 2 && clear(cell.point, w.point));
      if (match) return { advance: cell.first, space: match.point, target: match.target.id };
      // Rear troops can stage toward a free shoulder instead of waiting for
      // the entire route to open. Require forward progress in the local field.
      const near = nearestWindow(cell.point), gap = frontageDistance(cell.point, near.point);
      if (initialGap > stride * 2.5 && gap < bestGap) {
        bestGap = gap;
        follow = { advance: cell.first, space: cell.point, target: near.target.id };
      }
    }
    for (const [dx, dy] of offsets) {
      const x = cell.x + dx, y = cell.y + dy, key = `${x}:${y}`;
      if (Math.abs(x) > 4 || Math.abs(y) > 4 || visited.has(key)) continue;
      const point = { x: unit.x + x * stride, y: unit.y + y * stride };
      if (!geometry(point) || !clearPosition(point, unit.stats.radius, friendlyRadius, index, unit.team, soft, terrain, unit.id) ||
          !clear(cell.point, point, i === 0)) continue;
      visited.add(key);
      queue.push({ point, x, y, first: i === 0 ? point : cell.first });
    }
  }
  return follow;
}
