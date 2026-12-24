import type { Point, Soldier } from "../domain";
import type { SpatialIndex } from "../spatial-index";
import { soldierTickRate } from "./ai-config";

// A spear may pass through a gap in one allied rank, never a second
// rank or an occupied centreline. Use projected depth, not roster rows.
export function clearThrust(pike:Soldier,to:Point,bodies:readonly Soldier[],radius=0){
  if(openRay(pike,to,bodies,to))return true;
  if(radius<=0)return false;
  // A tip can reach either shoulder without going through a blocking body.
  const dx=to.x-pike.x,dy=to.y-pike.y,d=Math.hypot(dx,dy)||1;
  return [-1,1].some(sign=>openRay(pike,{x:to.x+sign*dy/d*radius*.75,
    y:to.y-sign*dx/d*radius*.75},bodies,to));
}
function openRay(pike:Soldier,to:Point,bodies:readonly Soldier[],target:Point){
  const dx=to.x-pike.x,dy=to.y-pike.y,d=Math.hypot(dx,dy);
  if(!d)return false;
  let near=Infinity,far=-Infinity;
  for(const v of bodies){
    if(v===pike || v===target || v.hp<=0)continue;
    const x=v.x-pike.x,y=v.y-pike.y,along=(x*dx+y*dy)/d;
    if(along<=0 || along>=d)continue;
    const side=Math.abs(x*dy-y*dx)/d;
    if(v.team!==pike.team){
      if(side<v.stats.radius*.8)return false;
      continue;
    }
    if(side>v.stats.radius+pike.stats.radius)continue;
    if(side<v.stats.radius*.5)return false;
    near=Math.min(near,along);far=Math.max(far,along);
    if(far-near>pike.stats.radius)return false;
  }
  return true;
}

export function prepared(pike:Soldier,time:number){
  return pike.kind==="spearman" && pike.hp>0 && !pike.moving && !!pike.brace &&
    pike.brace.readyAt<=time+1e-9 && (pike.control?.untilTick??0)<=Math.round(time*soldierTickRate);
}

export function assignPikes(units:readonly Soldier[],index:SpatialIndex,maxReach:number,
  charging:(u:Soldier)=>boolean,canStop:(p:Soldier,u:Soldier)=>boolean){
  const candidates:{u:Soldier;p:Soldier;distance:number;alignment:number}[]=[];
  for(const u of units){
    if(u.kind!=="cavalry" || u.hp<=0 || !charging(u))continue;
    const heading=u.followThrough?.heading??u.chargeHeading??u.heading;
    const nearby=index.nearby(u.x,u.y,maxReach,u.team===0?1:0);
    for(const p of nearby){
      if(p.kind!=="spearman" || !canStop(p,u))continue;
      const dx=p.x-u.x,dy=p.y-u.y,distance=Math.hypot(dx,dy);
      const alignment=(dx*Math.sin(heading)-dy*Math.cos(heading))/(distance||1);
      if(alignment<=0 || !clearThrust(p,u,nearby.concat(index.nearby(u.x,u.y,distance,u.team)),u.stats.radius))continue;
      candidates.push({u,p,distance,alignment});
    }
  }
  candidates.sort((a,b)=>a.distance-b.distance || b.alignment-a.alignment || a.p.id-b.p.id || a.u.id-b.u.id);
  const taken=new Set<number>(),pairs=new Map<Soldier,Soldier>();
  for(const {u,p} of candidates){
    if(taken.has(p.id) || pairs.has(u))continue;
    taken.add(p.id);pairs.set(u,p);
  }
  return pairs;
}
