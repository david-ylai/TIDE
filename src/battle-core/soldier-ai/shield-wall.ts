import type { Point, Soldier } from "../domain";
import type { BattleTerrain } from "../terrain";
import type { BattleRules } from "../rules";
import { classifyHitDirection } from "../melee-behavior";
import { soldierTickRate } from "./ai-config";

export function frontalShield(v:Soldier,from:Point,rules:BattleRules){
  const guard=rules.meleeBehaviors?.shield?.frontDefense;
  return v.meleeStyle==="shield" && !!guard &&
    classifyHitDirection(v,from,guard.dot).sector==="front";
}

export type Wall={extra:number;reduction:number;rear:Soldier[]};

// Sample the local wall before the first HP change of the batch. No roster
// assumptions: a dead, staggered or disconnected file cannot bridge a gap.
export function shieldWall(v:Soldier,bodies:readonly Soldier[],terrain:BattleTerrain,time:number):Wall{
  const tick=Math.round(time*soldierTickRate);
  if(v.meleeStyle!=="shield" || v.hp<=0 || (v.control?.untilTick??0)>tick)
    return {extra:0,reduction:0,rear:[]};
  const d=2*v.stats.radius,fx=Math.sin(v.heading),fy=-Math.cos(v.heading);
  let left=false,right=false,density=0;
  const behind:{u:Soldier;depth:number;side:number}[]=[];
  for(const u of bodies){
    if(u===v || u.hp<=0 || u.team!==v.team || (u.control?.untilTick??0)>tick ||
        (u.kind!=="infantry" && u.kind!=="spearman"))continue;
    const x=u.x-v.x,y=u.y-v.y;
    const depth=-(x*fx+y*fy),side=x*fy-y*fx;
    if(depth<-.55*d || depth>3*d || Math.abs(side)>1.6*d ||
        Math.cos(v.heading-u.heading)<Math.SQRT1_2 || !terrain.canAttack(v,u,false))continue;
    if(depth<=1.6*d)density++;
    if(Math.abs(depth)<=.55*d && Math.abs(side)>=.5*d && u.meleeStyle==="shield"){
      if(side<0)left=true;
      else right=true;
    }
    if(depth>=.6*d && Math.abs(side)<=.8*d)behind.push({u,depth,side});
  }
  behind.sort((a,b)=>a.depth-b.depth || Math.abs(a.side)-Math.abs(b.side) || a.u.id-b.u.id);
  const rear:Soldier[]=[];
  const first=behind[0];
  if(first && first.depth<=1.5*d){
    rear.push(first.u);
    const second=behind.find(s=>s.depth-first.depth>=.6*d && s.depth-first.depth<=1.5*d &&
      Math.abs(s.side-first.side)<=.8*d && terrain.canAttack(first.u,s.u,false));
    if(second)rear.push(second.u);
  }
  const extra=10*(Number(left)+Number(right));
  const support=rear.length===2 ? .25 : rear.length ? .15 : 0;
  const packed=Math.min(.10,.025*density);
  return {extra,reduction:Math.min(.55,extra/100+support+packed),rear};
}

// Move the farthest supporting rank first. Only transfer compression through
// a connected file. No recursive charge, control, damage or reflection.
export function transferPush(front:Soldier,wall:Wall,origin:Point,distance:number,
  canReceive:(u:Soldier)=>boolean,move:(u:Soldier,axis:Point,amount:number)=>void){
  const dx=front.x-origin.x,dy=front.y-origin.y,d=Math.hypot(dx,dy);
  if(!d || front.hp<=0 || !distance)return;
  const axis={x:dx/d,y:dy/d};
  const steps:{u:Soldier;amount:number}[]=[];
  let prior=front,pressure=distance;
  for(const u of wall.rear){
    if(u.hp<=0 || !canReceive(u))break;
    const x=u.x-prior.x,y=u.y-prior.y;
    const along=x*axis.x+y*axis.y,side=x*axis.y-y*axis.x;
    const radius=u.stats.radius+prior.stats.radius;
    if(along<=0 || Math.abs(side)>=radius)break;
    const gap=Math.max(0,along-Math.sqrt(radius*radius-side*side));
    pressure=(pressure-gap)*.5;
    if(pressure<=0)break;
    steps.push({u,amount:pressure});
    prior=u;
  }
  for(const {u,amount} of steps.reverse())move(u,axis,amount);
}
