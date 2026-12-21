import type { Point, Soldier } from "./domain";
import type { SpatialIndex } from "./spatial-index";

export const forwardOf = (origin: Point, target: Point, forward: Point): boolean =>
  (target.x - origin.x) * forward.x + (target.y - origin.y) * forward.y > 0;

export function segmentDistance(from: Point, to: Point, point: Point): number {
  const dx = to.x - from.x, dy = to.y - from.y;
  const t = Math.max(0, Math.min(1, ((point.x - from.x) * dx + (point.y - from.y) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(point.x - from.x - dx * t, point.y - from.y - dy * t);
}

type BodyIndex=Pick<SpatialIndex,"nearby"> & Partial<Pick<SpatialIndex,"someBody">>;
export function hasBody(index:BodyIndex,x:number,y:number,r:number,test:(u:Soldier)=>boolean){
  if(index.someBody)return index.someBody(x,y,r,test);
  return index.nearby(x,y,r,0).some(test) || index.nearby(x,y,r,1).some(test);
}

/** Only reject autonomous movement. Physics can still resolve contact or knockback. */
export function bodyPathClear(unit: Soldier, to: Point, index: BodyIndex, requireFreeEnd = false,
  from: Point = unit, leavingContact = true, friendlyScale = 1, enemyScale = 1,
  friendlyRadius = (u: Soldier) => u.stats.radius): boolean {
  const reach = Math.hypot(from.x - to.x, from.y - to.y);
  const mx = (from.x + to.x) / 2, my = (from.y + to.y) / 2;
  const left=Math.min(from.x,to.x),right=Math.max(from.x,to.x);
  const top=Math.min(from.y,to.y),bottom=Math.max(from.y,to.y);
  return !hasBody(index,mx,my,reach/2+unit.stats.radius,other=>{
    if (other.hp <= 0 || other.id === unit.id) return false;
    const clearance = other.team === unit.team
      ? (friendlyRadius(unit) + friendlyRadius(other)) * friendlyScale
      : (unit.stats.radius + other.stats.radius) * enemyScale;
    // The circular query also contains bodies far to either side of a long leg.
    const pad=clearance+1e-6;
    if(other.x<left-pad || other.x>right+pad || other.y<top-pad || other.y>bottom+pad)return false;
    if (requireFreeEnd && Math.hypot(to.x - other.x, to.y - other.y) < clearance) return true;
    // A body already touching may leave contact, but cannot cross further in.
    const d=segmentDistance(from,to,other)+0.001;
    return d<clearance && (!leavingContact || d<Math.hypot(from.x-other.x,from.y-other.y));
  });
}
