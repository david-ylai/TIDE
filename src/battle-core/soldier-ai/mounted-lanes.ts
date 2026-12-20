import type {Point,Soldier} from "../domain";
import type {BattleTerrain} from "../terrain";
import type {MountedLine} from "./mounted-line";
import {reservationTicks,soldierTickRate} from "./ai-config";

const distance=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y);
const add=(p:Point,d:Point,n:number)=>({x:p.x+d.x*n,y:p.y+d.y*n});
const dot=(a:Point,b:Point,d:Point)=>(a.x-b.x)*d.x+(a.y-b.y)*d.y;
const right=(axis:Point)=>({x:axis.y,y:-axis.x});

export function entryValue(v:Soldier,from:Point,time:number) {
  const h=v.brace?.heading??v.facing??(v.team===0?0:Math.PI);
  const front=dot(from,v,{x:Math.sin(h),y:-Math.cos(h)})>distance(from,v)*.5;
  if(v.kind==="archer")return 100;
  if(v.kind==="spearman")return !front?55:v.brace && v.brace.readyAt<=time?5:25;
  if(v.kind==="cavalry" && !v.chargeSpent)return 70;
  if(!front && v.attackAt>=0)return 80;
  if(v.meleeStyle==="shield")return front?45:75;
  return front?60:85;
}

// Closest relative approach during a shared time interval. Never move the other unit.
export function crossing(a:Point,b:Point,body:Soldier,start:number,duration:number,radius:number) {
  const step=body.moving && body.intendedTravel;
  if(!step || start>=1.5 || duration<=0)return false;
  const length=Math.hypot(step.x,step.y);
  const v=Math.min(soldierTickRate,body.stats.speed/(length||1));
  const x=a.x-body.x-step.x*v*start,y=a.y-body.y-step.y*v*start;
  const dx=(b.x-a.x)/duration-step.x*v,dy=(b.y-a.y)/duration-step.y*v;
  const t=Math.min(duration,1.5-start,Math.max(0,-(x*dx+y*dy)/(dx*dx+dy*dy||1)));
  return t>0 && Math.hypot(x+t*dx,y+t*dy)<Math.min(Math.hypot(x,y),radius+body.stats.speed*.1);
}

type Claim={team:number; target:number; lane:Point; landing:Point; time:number; radius:number};
export class MountedLanes {
  private claims=new Map<string,Claim>();
  release(id:string){this.claims.delete(id);}
  prune(live:Set<string>,targets:Set<number>,time:number){
    for(const [id,c] of this.claims)if(!live.has(id)||!targets.has(c.target)||
      time-c.time>=reservationTicks.lane/soldierTickRate)this.release(id);
  }
  reserve(id:string,u:Soldier,center:Point,point:Point,landing:Point,target:number,time:number,radius:number){
    const t=Math.min(1,u.stats.speed*.6/(distance(center,point)||1));
    const lane=add(center,{x:point.x-center.x,y:point.y-center.y},t);
    this.claims.set(id,{lane,landing,target,time,radius,team:u.team});
  }
  cost(id:string,u:Soldier,center:Point,point:Point,landing:Point,time:number,radius:number){
    let cost=0;
    const lane=add(center,{x:point.x-center.x,y:point.y-center.y},Math.min(1,u.stats.speed*.6/(distance(center,point)||1)));
    for(const [key,c] of this.claims){
      if(key===id || c.team!==u.team)continue;
      if(time-c.time<reservationTicks.lane/soldierTickRate && distance(lane,c.lane)<radius+c.radius)cost+=30;
      if(time-c.time<reservationTicks.landing/soldierTickRate && distance(landing,c.landing)<radius+c.radius)cost+=15;
    }
    return cost;
  }
}

export function coneRows(count:number,columns:number) {
  if(columns<1)throw new RangeError("No mounted columns");
  const rows:number[]=[];
  const growth=columns>=6?2:1;
  while(count>0){
    const size=Math.min(count,columns,count<=2 && !rows.length?count:1+growth*rows.length);
    rows.push(size);
    count-=size;
  }
  return rows;
}

// Keep longitudinal changes shallow. These are steering goals, never teleports.
export function coneLine(units:readonly Soldier[],center:Point,forward:Point,terrain:BattleTerrain,
  bodies:readonly Soldier[],time:number,spread=false):MountedLine {
  const side=right(forward),r=Math.max(...units.map(u=>u.stats.radius)),pitch=(spread?3.8:2.4)*r;
  const reach=Math.min(units[0].stats.speed*1.5,12*r);
  const clear=(offset:number)=>{
    const a=add(center,side,offset),b=add(a,forward,reach);
    return terrain.canMove(a,b,r) && !bodies.some(v=>v.team===units[0].team &&
      Math.abs(dot(v,a,side))<r+terrain.friendlyRadius(v) && dot(v,a,forward)>=0 && dot(v,a,forward)<reach);
  };
  const free=(n:number)=>clear(n*pitch);
  // A continuous broad front lets the ranks fan out into separate contact lanes.
  // Check each outer path before assigning a shallower cone, including its edges.
  const flankPitch=Math.ceil(r*2.4);
  const edge=(units.length-1)*flankPitch/2;
  const front=bodies.filter(v=>v.team!==units[0].team && dot(v,center,forward)>0);
  const depth=Math.min(...front.map(v=>dot(v,center,forward)));
  const face=front.filter(v=>dot(v,center,forward)<=depth+2*r).map(v=>dot(v,center,side));
  if(units.length>=4 && face.length>=units.length && Math.min(...face)<=-edge && Math.max(...face)>=edge){
    const ranked=units.slice().sort((a,b)=>dot(a,b,side)||a.id-b.id);
    const slots=new Map<number,Point>();
    for(const [i,u] of ranked.entries()){
      const x=i*flankPitch-edge;
      const y=(flankPitch*units.length/4-Math.abs(x))*.45;
      if(!clear(x) || !face.some(t=>Math.abs(t-x)<r*2) ||
        !terrain.canMove(u,add(add(center,side,x),forward,reach+y),r))break;
      slots.set(u.id,{x,y});
    }
    if(slots.size===units.length)return {forward,slots,at:time};
  }
  let lo=0,hi=0;
  while(lo>-4 && free(lo-1))lo--;
  while(hi<4 && free(hi+1))hi++;
  const width=Math.min(6,hi-lo+1);
  const shift=Math.max(lo+(width-1)/2,Math.min(hi-(width-1)/2,0));
  const sorted=units.slice().sort((a,b)=>dot(b,a,forward)||a.id-b.id);
  const slots=new Map<number,Point>();
  const rows=coneRows(units.length,width);
  rows.forEach((size,i)=>{
    const row=sorted.splice(0,size).sort((a,b)=>dot(a,b,side)||a.id-b.id);
    row.forEach((u,j)=>slots.set(u.id,{x:(j-(size-1)/2+shift)*pitch,y:-i*2.05*r}));
  });
  const mean=[...slots.values()].reduce((sum,p)=>sum+p.y,0)/units.length;
  for(const p of slots.values())p.y-=mean;
  return {forward,slots,at:time};
}

export function liveTail(u:Soldier,axis:Point,enemies:readonly Soldier[],terrain:BattleTerrain,dt:number) {
  if(u.chargeSpent || u.chargeDistance<=0 || (u.chargeStoppedSeconds??0)>=3*dt ||
    !terrain.sample(u.x,u.y).charge)return false;
  const side=right(axis);
  return enemies.some(v=>{
    if(v.team===u.team || v.hp<=0)return false;
    const along=dot(v,u,axis);
    return along>0 && Math.abs(dot(v,u,side))<=u.stats.radius+v.stats.radius+along*.43 &&
      terrain.canMove(u,v,u.stats.radius);
  });
}
