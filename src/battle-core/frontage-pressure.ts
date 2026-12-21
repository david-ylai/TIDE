import type { Point, Soldier } from "./domain";
import type { SpatialIndex } from "./spatial-index";
import type { BattleTerrain } from "./terrain";
import { bodyPathClear } from "./contact-space";
import { frontageDistance as distance, projection as dot } from "./frontage-windows";
import type { ShoulderBand } from "./contact-envelope";

interface Claim { point: Point; radius: number }
type ShoulderGuide = ShoulderBand & {
  readonly edgeAt?: (point: Point) => ShoulderBand;
  readonly front?: number;
  readonly travel?: Point;
  readonly traffic?: (wing: -1 | 1) => number;
};
export interface PressureRoute {
  readonly advance: Point;
  readonly space: Point;
  readonly direction: number;
  readonly wing?: -1 | 1;
  readonly target?: number;
}

export function pressureLegClear(unit: Soldier, from: Point, to: Point, terrain: BattleTerrain,
  index: Pick<SpatialIndex,"nearby">, soft: number, leaving = true): boolean {
  return terrain.canMove(from, to, unit.stats.radius) &&
    bodyPathClear(unit, to, index, true, from, leaving, soft, terrain.opposingPathScale, terrain.friendlyRadius);
}

/** Scout a local forward field, not a route to a weapon slot. A side step is only
 * useful if a legal next leg leads farther toward the live front. */
export function scoutPressure(unit: Soldier, foes: readonly Soldier[], forward: Point, side: Point,
  accepts: (point: Point) => boolean, reserved: readonly Claim[], terrain: BattleTerrain, index: Pick<SpatialIndex,"nearby">,
  soft: number, previousDirection = 0, opening?: Point, shoulder?: ShoulderGuide, stepScale = 1.65): PressureRoute | undefined {
  if (!foes.length) return;
  const stride = unit.stats.radius * stepScale;
  const target = foes.reduce((best, foe) => distance(unit, foe) < distance(unit, best) ? foe : best);
  const initialGap = distance(unit, target);
  const offsetFromOpening = opening ? Math.abs(dot(unit, side) - dot(opening, side)) : 0;
  const radius=terrain.friendlyRadius(unit);
  // All probes lie inside the projected grid. Drop only reservations
  // whose entire exclusion interval misses it, even on a rotated wing.
  const width=shoulder?.edgeAt ? 5 : 4;
  const spanX=stride*(width*Math.abs(side.x)+4*Math.abs(forward.x))+1e-6;
  const spanY=stride*(width*Math.abs(side.y)+4*Math.abs(forward.y))+1e-6;
  const local=reserved.length<16 ? reserved : reserved.filter(c=>{
    const pad=(c.radius+radius)*soft+.2;
    return Math.abs(c.point.x-unit.x)<=spanX+pad && Math.abs(c.point.y-unit.y)<=spanY+pad;
  });
  const claimed=(point:Point)=>{
    for(const c of local){
      const limit=(c.radius+radius)*soft+.2;
      if(Math.abs(c.point.x-point.x)<limit && Math.abs(c.point.y-point.y)<limit &&
        distance(c.point,point)<limit)return true;
    }
    return false;
  };
  const open = (from: Point, point: Point, leaving: boolean) =>
    (!leaving || !claimed(point)) && pressureLegClear(unit, from, point, terrain, index, soft, leaving);
  const offsets = [[0, 1], [-1, 1], [1, 1], [-1, 0], [1, 0]] as const;
  const queue = [{ x: 0, y: 0, point: unit as Point, first: unit as Point, direction: 0, cost: 0 }];
  const visited=new Uint8Array(5*16);
  visited[5]=1;
  let best: PressureRoute | undefined, bestScore = 0;
  const startingSide = dot(unit, side);
  for (let i = 0; i < queue.length; i++) {
    const cell = queue[i];
    for (const [sx, sy] of offsets) {
      const x = cell.x + sx, y = cell.y + sy;
      const key = y * 16 + x + 5;
      if (y > 4 || Math.abs(x) > width || visited[key]) continue;
      const point = {
        x: unit.x + stride * (x * side.x + y * forward.x),
        y: unit.y + stride * (x * side.y + y * forward.y),
      };
      // Geometry is independent of the incoming edge. A blocked leg or
      // a first-step claim can still be approached from another cell.
      if(!accepts(point)){visited[key]=1;continue;}
      if (!open(cell.point, point, i === 0)) continue;
      visited[key]=1;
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
        const startBand = shoulder.edgeAt?.(unit) ?? shoulder;
        const endBand = shoulder.edgeAt?.(point) ?? shoulder;
        score = 0;
        for (const [sign, key] of [[-1, "left"], [1, "right"]] as const) {
          const startEdge = startBand[key] + sign * unit.stats.radius;
          const endEdge = endBand[key] + sign * unit.stats.radius;
          const startGap = Math.max(0, sign * (startEdge - startingSide)) / stride;
          const gap = Math.max(0, sign * (endEdge - lateral)) / stride;
          const outward = startGap - gap, outside = gap < .15;
          const alongFace = shoulder.front !== undefined && dot(point, forward) >= shoulder.front - stride;
          const hug = alongFace ? Math.abs(endEdge - lateral) / stride : 0;
          const startHug = alongFace ? Math.abs(startEdge - startingSide) / stride : 0;
          const turnIn = shoulder.edgeAt && outside && gap <= startGap && hug < startHug - .35;
          if (gap > startGap || (!outside && (outward < .65 || y === 0 && outward < 1.8)) ||
              (outside && y === 0 && outward < .65 && !turnIn)) continue;
          const travel = shoulder.travel;
          const continuityDot = travel ? ((first.x - unit.x) * travel.x + (first.y - unit.y) * travel.y) /
            (distance(first, unit) * Math.hypot(travel.x, travel.y) || 1) : 0;
          const value = (outside ? 2 + y * 1.50 : y * .40) + outward * .9 - cost * .38 +
            (continuityDot < 0 ? continuityDot * 3.25 : continuityDot * .75) +
            (previousDirection === sign ? .85 : 0) - startGap * .22 - (shoulder.edgeAt ? hug * .95 : 0) -
            (previousDirection === sign ? 0 : Math.min(2.6, (shoulder.traffic?.(sign) ?? 0) * .30));
          if (value > score) { score = value; wing = sign; }
        }
      }
      if (score <= bestScore) continue;
      bestScore = score;
      best = { advance: first, space: point, direction: wing ?? firstSide, target: target.id, ...(wing ? { wing } : {}) };
    }
  }
  return best;
}
