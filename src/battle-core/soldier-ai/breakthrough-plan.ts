import type { Point, Soldier } from "../domain";
import type { BattleTerrain } from "../terrain";
import { aiTiming, soldierTickRate } from "./ai-config";
import { frontalShield, shieldWall } from "./shield-wall";
import { clearThrust, prepared } from "./pike-interception";
import type { BattleRules } from "../rules";
import { entryValue } from "./mounted-lanes";

export type Entry = {contacts:number;eta:number;defense:number;rear:number;wedge:number;traffic:number;exit:number};
export function entryScore(s:Entry){
  return 25*s.contacts+20*s.eta+15*s.defense+15*s.rear+10*s.wedge+10*s.traffic+5*s.exit;
}

const gap=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y);
function predict(u:Soldier,t:number){
  const v=u.moving && u.intendedTravel;
  if(!v)return u;
  const scale=t*Math.min(soldierTickRate,u.stats.speed/(Math.hypot(v.x,v.y)||1));
  return {x:u.x+v.x*scale,y:u.y+v.y*scale};
}

// Only refine the final approach. The tactical objective and lane owners stay intact.
export function breachAxis(riders:readonly Soldier[],center:Point,forward:Point,goal:Point,
  bodies:readonly Soldier[],terrain:BattleTerrain,time:number,runup:number,
  laneCost:(landing:Point)=>number,defenses?:BattleRules,reserved?:ReadonlySet<number>){
  const leader=riders[0],r=leader.stats.radius,speed=leader.stats.speed;
  const range=gap(center,goal);
  if(range<=r*4 || speed<=0)return forward;
  const lead=Math.min(aiTiming.leadSeconds,range/speed);
  const front=bodies.filter(v=>v.hp>0 && v.team!==leader.team && gap(v,goal)<30*r)
    .map(u=>({u,p:predict(u,lead)}));
  const friends=bodies.filter(v=>v.team===leader.team && v.hp>0 && gap(v,center)<range+6*r);
  // A clear, unopposed approach already has a verified route.
  if(!front.length || !reserved?.size && !friends.length && !front.some(({u})=>u.meleeStyle==="shield" || u.kind==="spearman"))
    return forward;
  const width=Math.max(...riders.map(u=>Math.abs((u.x-center.x)*forward.y-(u.y-center.y)*forward.x)))+r;
  // Keep the existing intercept when mounted opponents are already crossing it.
  const inLane=(p:Point)=>{
    const x=p.x-center.x,y=p.y-center.y,d=x*forward.x+y*forward.y;
    return d>0 && d<range+width && Math.abs(x*forward.y-y*forward.x)<width+r;
  };
  if(front.some(({u,p})=>u.kind==="cavalry" && (inLane(u) || inLane(p))))return forward;
  const shields=new Map<Soldier,number>();
  let best=forward,score=-Infinity;
  const side={x:-forward.y,y:forward.x};
  for(const offset of [0,-2,2,-4,4]){
    const angle=Math.atan2(offset*r,range);
    if(Math.abs(angle)>Math.PI/9)continue;
    const axis=offset===0?forward:{x:forward.x*Math.cos(angle)+side.x*Math.sin(angle),
      y:forward.y*Math.cos(angle)+side.y*Math.sin(angle)};
    const along=(p:Point)=>(p.x-center.x)*axis.x+(p.y-center.y)*axis.y;
    const across=(p:Point)=>(p.x-center.x)*axis.y-(p.y-center.y)*axis.x;
    const to=(u:Point,d:number)=>({x:u.x+d*axis.x,y:u.y+d*axis.y});
    const landing=to(center,range);
    if(!terrain.canMove(center,landing,r) || !terrain.sample(landing.x,landing.y).charge)continue;
    const targets=front.map(({u,p})=>({u,depth:along(p),side:across(p)}))
      .filter(v=>v.depth>0 && v.depth<range+width && Math.abs(v.side)<=width+v.u.stats.radius)
      .sort((a,b)=>a.depth-b.depth || a.u.id-b.u.id);
    if(!targets.length)continue;
    const depth=targets[0].depth;
    let clear=0,contacts=0,defense=0,rear=0,exits=0,claimed=0;
    const claims=new Set<number>();
    for(const u of riders){
      const x=across(u),y=along(u);
      const step=Math.max(0,depth-y);
      if(!terrain.canMove(u,to(u,step),u.stats.radius))continue;
      clear++;
      const target=targets.find(v=>v.depth>y && Math.abs(v.side-x)<=r+v.u.stats.radius);
      if(!target || target.depth-y+u.chargeDistance<runup)continue;
      // Several riders following in the same file cannot all reach a single body.
      if(claims.has(target.u.id))continue;
      claims.add(target.u.id);
      contacts++;
      // Still a real obstacle. Lower only the steering reward when another
      // formation is already closing on that remnant.
      if(reserved?.has(target.u.squad))claimed++;
      let value=entryValue(target.u,center,time);
      if(defenses){
        // Estimate the first reachable pike at the point of contact.
        const touch=to(u,Math.max(0,target.depth-y-r-target.u.stats.radius));
        const covered=targets.some(({u:p})=>{
          if(!prepared(p,time))return false;
          const dx=touch.x-p.x,dy=touch.y-p.y,d=Math.hypot(dx,dy);
          return d>0 && d<=defenses.balance.pikeStopDistance &&
            (dx*Math.sin(p.heading)-dy*Math.cos(p.heading))/d>defenses.balance.pikeFrontalDot &&
            terrain.canAttack(p,touch,false) && clearThrust(p,touch,bodies,r);
        });
        if(defenses.soldierAI?.shieldSupport && frontalShield(target.u,touch,defenses)){
          let penalty=shields.get(target.u);
          if(penalty===undefined){
            const wall=shieldWall(target.u,bodies,terrain,time);
            penalty=wall.extra+20*wall.reduction;
            shields.set(target.u,penalty);
          }
          value=Math.max(0,value-penalty);
        }
        if(covered)value=Math.min(value,5);
        else if(value===5)value=25;
      }
      defense+=value/100;
      if(targets.some(v=>v.depth>=target.depth && v.u.kind==="archer" && Math.abs(v.side-x)<=r*2))rear++;
      const exit=to(u,target.depth-y+4*r);
      if(terrain.canMove(u,exit,r) && !targets.some(v=>v.depth>target.depth &&
          v.depth<=target.depth+4*r && Math.abs(v.side-x)<r+v.u.stats.radius))exits++;
    }
    if(!contacts || clear<riders.length)continue;
    const blocked=friends.filter(u=>{
      const p=predict(u,Math.min(lead,Math.max(0,along(u)/speed)));
      return along(p)>0 && along(p)<depth && Math.abs(across(p))<width+u.stats.radius;
    }).length;
    const value=entryScore({contacts:(contacts-claimed)/riders.length,eta:1/(1+depth/speed),
      defense:defense/contacts,rear:rear/contacts,wedge:clear/riders.length*Math.cos(angle),
      traffic:1/(1+blocked+laneCost(landing)/15),exit:exits/contacts});
    if(value>score){score=value;best=axis;}
  }
  return best;
}
