import type { Soldier } from "../domain";
import type { BattleRules } from "../rules";
import type { SpatialIndex } from "../spatial-index";
import type { BattleTerrain } from "../terrain";
import { penetrationLimit } from "./charge-momentum";
import { angleDelta } from "../movement-policy";
import { bodyPathClear } from "../contact-space";

// The first formation's release flag stays set. A new run uses only movement
// already ordered by the regiment or its global pursuit, never a run-up goal.
export function forwardTravel(u:Soldier,distance:number,rules:BattleRules,dt:number) {
  const goal=u.chargeGoal, step=u.intendedTravel;
  if(!goal || !step || !u.moving || u.followThrough || u.coastingStep || u.coast || u.attackAt>=0)return 0;
  let x=goal.x-u.prevX,y=goal.y-u.prevY;
  let d=Math.hypot(x,y);
  const s=Math.hypot(step.x,step.y);
  if(d<=u.stats.radius*2 || s<Math.max(rules.balance.motionThreshold,u.stats.speed*dt*.25))return 0;
  const alignment=Math.cos(rules.charge.maxTurn);
  if(step.x*x+step.y*y<s*d*alignment){
    // A formation retarget may disagree with the still-valid local approach.
    // Credit at most one projection and keep the same forward cone on both.
    if(!rules.soldierAI?.continuousRunup || !goal.approach)return 0;
    x=goal.approach.x-u.prevX;
    y=goal.approach.y-u.prevY;
    d=Math.hypot(x,y);
    if(d<=u.stats.radius*2 || step.x*x+step.y*y<s*d*alignment)return 0;
  }
  const toward=((u.x-u.prevX)*x+(u.y-u.prevY)*y)/d;
  // Collision correction cannot create credit beyond the requested travel.
  return Math.max(0,Math.min(distance,toward,s,u.stats.speed*(1+rules.cavalryTrial!.speedGain)*dt));
}

export function coastLength(diameter:number,killed:boolean,pushed:boolean,nearby:number) {
  if(nearby>=3)return diameter*.25;
  if(killed && !nearby)return diameter*1.75;
  return diameter*(pushed?1.25:.75);
}

// A reachable second body keeps the six-tick follow-through. Otherwise the
// last hit starts non-damaging deceleration. Both use the actual impact axis.
export function afterImpact(u:Soldier,v:Soldier,pushed:boolean,index:SpatialIndex,rules:BattleRules,
  energy?:number,previous?:Soldier["followThrough"]) {
  const run=u.followThrough;
  const budget=run??previous;
  if(rules.soldierAI?.momentumImpact){
    // The second hit consumes the same time and travel budget, never a new ray.
    const cap=penetrationLimit(energy??0,2*u.stats.radius);
    if(!budget || !cap || u.hp<=0){
      u.followThrough=u.coast=undefined;
      return;
    }
    budget.remaining=Math.min(budget.remaining,cap);
  }
  const heading=run?.heading??(rules.soldierAI?.momentumImpact?previous?.heading:undefined)??u.heading;
  const dx=Math.sin(heading),dy=-Math.cos(heading),diameter=2*u.stats.radius;
  const range=(run?.remaining??0)+diameter*2;
  let nearby=0;
  let approach: {turn:number;distance:number;id:number}|undefined;
  let possible=false;
  for(const team of [0,1] as const)for(const other of index.nearby(u.x,u.y,range,team)){
    if(other===u || other.hp<=0 || other===v)continue;
    const x=other.x-u.x,y=other.y-u.y;
    if(Math.hypot(x,y)<diameter*2)nearby++;
    if(!run || other.team===u.team)continue;
    const reach=u.stats.radius+other.stats.radius+rules.cavalryTrial!.contactMargin;
    const lead=other.stats.speed*rules.soldierAI!.impact!.ticks/rules.balance.hz;
    const along=x*dx+y*dy;
    if(along<=0 || along>run.remaining+reach+lead || Math.abs(x*dy-y*dx)>reach+lead)continue;
    if(!rules.soldierAI?.momentumImpact)return;
    possible=true;
    // Correct once from the original impact axis. Never home in on a target.
    const turn=angleDelta(Math.atan2(x,-y),heading);
    const distance=Math.hypot(x,y);
    if(distance>run.remaining+reach || Math.abs(turn)>(v.hp<=0 && (energy??0)>=90?Math.PI/6:Math.PI/9))continue;
    if(!approach || distance<approach.distance || distance===approach.distance && other.id<approach.id)
      approach={turn,distance,id:other.id};
  }
  if(run && possible){
    // Stay on axis in a packed foot line. Mounted opponents can separate rapidly.
    if(approach && (nearby<3 || v.hp<=0 || v.kind==="cavalry"))run.heading+=approach.turn;
    return;
  }
  u.followThrough=undefined;
  const total=coastLength(diameter,v.hp<=0,pushed,nearby);
  if(rules.soldierAI?.momentumImpact && budget){
    const distance=Math.min(total,budget.remaining);
    u.coast=distance>=rules.balance.motionThreshold?
      {heading,total:distance,remaining:distance,until:budget.until}:undefined;
  }else u.coast={heading,total,remaining:total};
}

export function coastStep(u:Soldier,terrain:BattleTerrain,index:SpatialIndex,rules:BattleRules,dt:number,
  authorize:()=>boolean) {
  const c=u.coast;
  if(!c || Math.abs(angleDelta(c.heading,u.heading))>rules.charge.maxTurn)return false;
  const ground=terrain.sample(u.x,u.y);
  const step=Math.min(c.remaining,u.stats.speed*dt*ground.speed*Math.sqrt(c.remaining/c.total));
  const x=Math.sin(c.heading)*step,y=-Math.cos(c.heading)*step;
  const to={x:u.x+x,y:u.y+y};
  if(step<rules.balance.motionThreshold || !ground.charge || !terrain.sample(to.x,to.y).charge ||
    !terrain.canMove(u,to,u.stats.radius) || !bodyPathClear(u,to,index,false,u,true,
      rules.balance.softCollision,terrain.opposingPathScale,terrain.friendlyRadius) || !authorize())return false;
  u.x=to.x;u.y=to.y;
  u.moving=true;
  u.coastingStep=true;
  u.intendedTravel={x,y};
  u.movementIntent="engaging";
  c.remaining-=step;
  if(c.remaining<rules.balance.motionThreshold)u.coast=undefined;
  return true;
}
