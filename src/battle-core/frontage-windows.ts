import type { WindowClaims } from "./front-space";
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

const angle = (a: number) => ({ cos: Math.cos(a), sin: Math.sin(a) });
const angles = Array.from({ length: 17 }, (_, i) => (i - 8) * Math.PI / 16).map(angle);
const shoulderAngles = Array.from({ length: 21 }, (_, i) => (i - 10) * Math.PI / 16).map(angle);

/** Sample the usable weapon annulus of actual targets rather than deployment rows. */
export function attackWindows(radius: number, range: number, enemy: readonly Soldier[], forward: Point,
  acceptsZone: (p: Point) => boolean, terrain: BattleTerrain, index: Pick<SpatialIndex,"localBodies">, soft: number,
  alongEdge = false, friendlyRadius = radius): Window[] {
  const side = { x: -forward.y, y: forward.x };
  const windows: Window[] = [];
  const seen = new Set<number|string>();
  const enemyScale = terrain.opposingPathScale;
  for (const target of enemy) {
    const min = (radius + target.stats.radius) * enemyScale + 0.7, max = range + target.stats.radius - 1;
    if (min > max) continue;
    let bodies: ReturnType<SpatialIndex["localBodies"]> | undefined;
    const clear = (p: Point) => {
      // The projected arc fits inside this square. Test the original per-point
      // index bounds before applying the exact circular clearance.
      bodies ??= index.localBodies(target.x, target.y, max * Math.hypot(forward.x,forward.y) + radius + 0.01);
      for (const item of bodies) {
        if (item.maxX < p.x-radius || item.minX > p.x+radius ||
            item.maxY < p.y-radius || item.minY > p.y+radius) continue;
        const u=item.unit;
        if (u.hp>0 && frontageDistance(u,p) < (u.team === target.team ?
          (radius+u.stats.radius)*enemyScale : (friendlyRadius+terrain.friendlyRadius(u))*soft) + 0.15) return false;
      }
      return true;
    };
    const mid = Math.min(max, min + radius * 1.7);
    // Sampling the same arc twice cannot produce a new window.
    for (const d of mid === max ? [min, max] : [min, mid, max]) {
      for (const a of alongEdge ? shoulderAngles : angles) {
        const point = { x: target.x - forward.x * d * a.cos + side.x * d * a.sin,
          y: target.y - forward.y * d * a.cos + side.y * d * a.sin };
        // Preserve the original two-unit bins, including negative map edges.
        const x=Math.round(point.x/2),y=Math.round(point.y/2);
        const key=Math.abs(x)<32768 && Math.abs(y)<32768 ? x*65536+y : x+":"+y;
        if (seen.has(key) || !acceptsZone(point) || !terrain.isFree(point, radius) ||
            !terrain.canAttack(point, target, false) || !clear(point)) continue;
        seen.add(key);
        windows.push({ point, target });
      }
    }
  }
  return windows;
}

function clearPosition(point: Point, radius: number, friendlyRadius: number, index: Pick<SpatialIndex,"nearby">,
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
  terrain: BattleTerrain, index: Pick<SpatialIndex,"nearby">, geometry: (p: Point) => boolean, soft: number, previous?: Point,
  directOnly = false, maxApproach = 82, claims?: WindowClaims): WindowRoute | undefined {
  const range = terrain.attackRange(unit);
  const clear = (from: Point, to: Point, leaving = false) => terrain.canMove(from, to, unit.stats.radius) &&
    bodyPathClear(unit, to, index, false, from, leaving, soft, terrain.opposingPathScale, terrain.friendlyRadius);
  const friendlyRadius = terrain.friendlyRadius(unit);
  const available:{point:Point;target:Soldier;cost:number}[]=[];
  for(const {point,target} of windows){
    if(Math.abs(unit.x-point.x)>maxApproach || Math.abs(unit.y-point.y)>maxApproach)continue;
    const d=frontageDistance(unit,point);
    if(d>maxApproach || frontageDistance(point,target)>range+target.stats.radius)continue;
    if(claims ? claims.blocked(point,friendlyRadius) : reserved.some(r=>{
      const separation=(r.radius+friendlyRadius)*soft+.3;
      return Math.abs(r.point.x-point.x)<separation && Math.abs(r.point.y-point.y)<separation &&
        frontageDistance(r.point,point)<separation;
    }))continue;
    available.push({point,target,cost:d+(previous?Math.min(5,frontageDistance(previous,point)*.4):0)});
  }
  available.sort((a,b)=>a.cost-b.cost || a.target.id-b.target.id);
  for (const w of available) if (clear(unit, w.point, true)) return { advance: w.point, space: w.point, target: w.target.id };
  if (directOnly || !available.length) return undefined;
  const stride = unit.stats.radius * 2.1;
  const offsets = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]];
  const queue = [{ point: { x: unit.x, y: unit.y }, x: 0, y: 0, first: unit as Point }];
  // Each soldier has a separate 9x9 search. A blocked destination stays
  // blocked, but an obstructed edge may be approached from a different cell.
  const visited=new Uint8Array(81);
  visited[40]=1;
  const nearestWindow = (p: Point) => {
    let near = available[0], gap = frontageDistance(p, near.point);
    for (let i=1; i<available.length; i++) {
      const w=available[i];
      if (Math.abs(p.x-w.point.x)>=gap || Math.abs(p.y-w.point.y)>=gap) continue;
      const d=frontageDistance(p,w.point);
      if (d<gap) { near=w; gap=d; }
    }
    return { near, gap };
  };
  const initialGap = nearestWindow(unit).gap;
  let follow: WindowRoute | undefined, bestGap = initialGap - stride * 1.5;
  for (let i = 0; i < queue.length; i++) {
    const cell = queue[i];
    if (i > 0) {
      const match = available.find(w => Math.abs(cell.point.x-w.point.x)<stride*2 &&
        Math.abs(cell.point.y-w.point.y)<stride*2 && frontageDistance(cell.point,w.point)<stride*2 &&
        clear(cell.point,w.point));
      if (match) return { advance: cell.first, space: match.point, target: match.target.id };
      // Rear troops can stage toward a free shoulder instead of waiting for
      // the entire route to open. Require forward progress in the local field.
      if(initialGap>stride*2.5 && bestGap>0){
        const {near,gap}=nearestWindow(cell.point);
        if(gap<bestGap){
          bestGap=gap;
          follow={advance:cell.first,space:cell.point,target:near.target.id};
        }
      }
    }
    for (const [dx, dy] of offsets) {
      const x = cell.x + dx, y = cell.y + dy, key = (y+4)*9+x+4;
      if (Math.abs(x) > 4 || Math.abs(y) > 4 || visited[key]) continue;
      const point = { x: unit.x + x * stride, y: unit.y + y * stride };
      if (!geometry(point) || !clearPosition(point, unit.stats.radius, friendlyRadius, index, unit.team, soft, terrain, unit.id)) {
        visited[key]=1;
        continue;
      }
      if(!clear(cell.point,point,i===0))continue;
      visited[key]=1;
      queue.push({ point, x, y, first: i === 0 ? point : cell.first });
    }
  }
  return follow;
}
