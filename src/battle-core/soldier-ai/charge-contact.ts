import type { Soldier } from "../domain";
import type { SpatialIndex } from "../spatial-index";

// First body on the actual heading, including a screen that replaced the lock.
export function firstBody(u:Soldier,index:SpatialIndex,margin:number,broad:number,
  valid:(v:Soldier)=>boolean) {
  const dx=Math.sin(u.heading),dy=-Math.cos(u.heading);
  let target:Soldier|undefined,at=Infinity;
  for(const v of index.nearby(u.x,u.y,u.stats.radius+margin+broad,u.team===0?1:0)){
    const x=v.x-u.x,y=v.y-u.y,lead=x*dx+y*dy;
    const r=u.stats.radius+v.stats.radius,side=x*dy-y*dx;
    if(v.hp<=0 || lead<=0 || Math.abs(side)>r || !valid(v))continue;
    const t=lead-Math.sqrt(Math.max(0,r*r-side*side));
    if(t<at || t===at && v.id<(target?.id??Infinity)){at=t;target=v;}
  }
  return target;
}

export type ContactStrike={
  u:Soldier;v:Soldier;heading:number;startX:number;startY:number;
  run?:Soldier["followThrough"];attackId?:number;
};

// Sum directions before limiting the magnitude. Opposing charges can cancel.
export function combinedPush(strikes:readonly ContactStrike[],target:Soldier,cap:number){
  let x=0,y=0;
  for(const s of strikes){
    const dx=target.x-s.startX,dy=target.y-s.startY,d=Math.hypot(dx,dy)||1;
    const fx=.7*Math.sin(s.heading)+.3*dx/d,fy=-.7*Math.cos(s.heading)+.3*dy/d;
    const length=Math.hypot(fx,fy)||1;
    x+=fx/length;y+=fy/length;
  }
  const length=Math.hypot(x,y);
  return {x:target.x-x,y:target.y-y,distance:length<1e-8?0:cap*Math.min(1,length)};
}
