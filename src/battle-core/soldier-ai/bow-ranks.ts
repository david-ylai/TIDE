import { segmentDistance } from "../contact-space";
import type { Point, Soldier, Squad } from "../domain";
import { pressureLegClear } from "../frontage-pressure";
import type { SpatialIndex } from "../spatial-index";
import type { BattleTerrain } from "../terrain";

const distance = (a:Point,b:Point) => Math.hypot(a.x-b.x,a.y-b.y);
type Group = Point & { squad:Squad; living:Soldier[] };

// Two staggered rows perpendicular to the local line of fire. The rear row
// stays just inside reach; front archers make room only during cooldown.
export function bowRanks(groups:readonly Group[], firing:Set<number>, terrain:BattleTerrain,
  index:SpatialIndex, time:number, dt:number, soft:number, gaps:ReadonlyMap<number,Point>,
  nearest:(u:Soldier,range:number)=>Soldier|undefined, get:(id:number)=>Soldier|undefined,
  unavailable:(u:Soldier)=>boolean, cover=false) {
  const moves = new Map<number,Point>();
  for (const group of groups) {
    const {squad,living} = group;
    if (!firing.has(squad.id) || living.length<=3) continue;
    const rear = living.filter(u=>u.movementWait==="body" && (u.bowTrail?.stalled??0)>=.15 &&
      u.attackAt<0 && !u.garrison && !unavailable(u) && !gaps.has(u.id) && time>=u.cooldown)
      .sort((a,b)=>(b.bowTrail?.stalled??0)-(a.bowTrail?.stalled??0) || a.id-b.id);
    if (!rear.length) continue;
    // Give transient congestion time to clear before moving a firing row.
    let focus: Soldier | undefined, foe: Soldier | undefined;
    for (const u of rear) {
      if ((u.bowTrail?.stalled??0)+1e-8<.4) break;
      const v=nearest(u,terrain.attackRange(u)+2*u.stats.radius);
      if (!v || distance(u,v)<=terrain.attackRange(u)+v.stats.radius) continue;
      focus=u;
      foe=v;
      break;
    }
    if (!focus || !foe) continue;
    const r=focus.stats.radius, reach=terrain.attackRange(focus);
    const anchor=foe;
    const d=distance(focus,foe);
    if (distance(group,foe)<reach*.75) continue;
    const x=(foe.x-focus.x)/d, y=(foe.y-focus.y)/d;
    const side=(p:Point)=>(p.y-group.y)*x-(p.x-group.x)*y;
    const pitch=2*r*soft+.2;
    const slots=squad.slots??[];
    const width=Math.max(0,...slots.map(p=>p.x))-Math.min(0,...slots.map(p=>p.x))+2*r;
    const enemy=groups.find(p=>p.squad.id===foe.squad);
    const spread=enemy?.living.map(side)??[0];
    const half=Math.min(width*.75, Math.ceil(living.length/2)*pitch/2,
      Math.max(width*.5,(Math.max(...spread)-Math.min(...spread))/2+pitch));
    const taken=living.flatMap(u=>gaps.has(u.id)?[gaps.get(u.id)!]:[]);
    const origin=side(focus);
    // Compare the obstructed portion of each rear approach before and after
    // a shift. A vacant endpoint alone does not guarantee an open approach.
    const lanes:{unit:Soldier; end:Point}[]=[];
    const opensLane=(u:Soldier,p:Point)=>{
      let opens=false;
      for (const {unit,end} of lanes) {
        const clearance=(u.stats.radius+unit.stats.radius)*soft;
        const before=segmentDistance(unit,end,u);
        const after=segmentDistance(unit,end,p);
        if (after<clearance && after<before) return false;
        if (before<clearance && after>=clearance) opens=true;
      }
      return opens;
    };
    const reserve=(u:Soldier,front:boolean)=>{
      const offset=front ? .5 : 0;
      const column=Math.round((side(u)-origin)/pitch-offset);
      const stride=dt*u.stats.speed*terrain.sample(u.x,u.y).speed;
      const budget=front ? Math.min(.3,u.cooldown-time-dt) : .3;
      for (const i of [column,column-1,column+1]) {
        const lateral=origin+(i+offset)*pitch;
        if (Math.abs(lateral)>half || Math.abs(lateral-side(u))>pitch) continue;
        const depth=reach+anchor.stats.radius-.25*r-(front ? .9*pitch : 0);
        const p={x:anchor.x-x*depth-y*(lateral-origin),y:anchor.y-y*depth+x*(lateral-origin)};
        const travel=distance(u,p);
        if (travel<.1 || travel>stride*budget/dt || distance(p,anchor)>reach+anchor.stats.radius ||
            (p.x-u.x)*x+(p.y-u.y)*y<=0 || taken.some(q=>distance(p,q)<pitch-.1) ||
            !pressureLegClear(u,u,p,terrain,index,soft)) continue;
        if (cover && front && !opensLane(u,p)) continue;
        moves.set(u.id,p);
        taken.push(p);
        return;
      }
    };
    const waiting=rear.filter(u=>distance(u,foe)<=reach+2*r+foe.stats.radius && !nearest(u,reach));
    for (const u of waiting) reserve(u,false);
    if (cover) {
      for (const unit of living) {
        const end=moves.get(unit.id)??gaps.get(unit.id);
        if (end) lanes.push({unit,end});
        else if (waiting.includes(unit)) {
          const length=distance(unit,anchor);
          const fraction=1-(reach+anchor.stats.radius-.25*r)/length;
          lanes.push({unit,end:{x:unit.x+(anchor.x-unit.x)*fraction,y:unit.y+(anchor.y-unit.y)*fraction}});
        }
      }
    }
    for (const u of [...living].sort((a,b)=>a.id-b.id)) {
      if (u.garrison || u.attackAt>=0 || u.cooldown<=time+dt || unavailable(u) ||
          gaps.has(u.id) || get(u.target)!==foe || distance(u,foe)>reach+foe.stats.radius) continue;
      if (waiting.some(v=>!moves.has(v.id) && distance(u,v)<3*r && Math.abs(side(u)-side(v))<pitch))
        reserve(u,true);
    }
  }
  return moves;
}
