import type { Point,Soldier } from "./domain";
import type { BattleTerrain } from "./terrain";
import type { SpatialIndex } from "./spatial-index";
import type { SquadPosition } from "./squad-tactics";
import type { DecisionSchedule } from "./decision-schedule";
import type { FiringMarch,TerrainMarch } from "./terrain-march";

const gap=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y);
const legal=(u:Soldier,p:Point,foe:Soldier,terrain:BattleTerrain)=>foe.hp>0 &&
  gap(p,foe)<=terrain.attackRange({...u,...p})+foe.stats.radius && terrain.canArrowTravel(p,foe);

type Aim={at:number; revision:number; target?:Soldier; spot?:Point};
type AdvanceAim=Aim & { route?:FiringMarch; stationarySince:number };

export class HighlandBows {
  private readonly groundAims=new Map<number,Aim>();
  private readonly garrisonAims=new Map<number,Aim>();
  private readonly advancingAims=new Map<number,AdvanceAim>();
  private readonly laneAims=new Map<number,Aim>();

  advance(group:SquadPosition,opponents:readonly SquadPosition[],terrain:BattleTerrain,index:SpatialIndex,
    march:TerrainMarch,time:number,decisions?:DecisionSchedule) {
    const old=this.advancingAims.get(group.squad.id), revision=terrain.navigation.revision;
    const units=group.living, bow=units[0];
    const shooting=new Set(units.filter(u=>u.attackAt>=0 || index.nearby(
      u.x,u.y,terrain.attackRange(u),u.team===0?1:0).some(v=>legal(u,u,v,terrain))).map(u=>u.id));
    if(shooting.size===units.length) return {aim:undefined,shooting};
    const walkers=units.filter(u=>!shooting.has(u.id));
    const moving=walkers.some(u=>u.moving && gap(u,{x:u.prevX,y:u.prevY})>.15);
    if(moving&&old)old.stationarySince=time;
    if(old?.revision===revision && (old.target?.hp??1)>0 && time<old.at)
      return {aim:old,shooting};
    const center=units.reduce((p,u)=>({x:p.x+u.x/units.length,y:p.y+u.y/units.length}),{x:0,y:0});
    const reach=bow.stats.range;
    const foes=opponents.slice().sort((a,b)=>gap(a,center)-gap(b,center)).flatMap(p=>
      p.living.slice().sort((a,b)=>gap(a,center)-gap(b,center)).slice(0,3));
    const stalled=!!old?.route && time-old.stationarySince>=1.3;
    if(old?.revision===revision && old.route && old.spot && !stalled && foes.some(e=>legal(bow,old.spot!,e,terrain))) {
      // A different legal target is not a reason to tear up a formation's route.
      old.at=time+.45;
      return {aim:old,shooting};
    }
    const ground=foes.flatMap(foe=>{
      const normal=Math.atan2(center.y-foe.y,center.x-foe.x);
      return [0,1,-1,2,-2,3,-3,4,-4,5,-5,6].flatMap(turn=>[.76,.55,.92].map(f=>{
        const a=normal+turn*Math.PI/6;
        return {x:foe.x+Math.cos(a)*reach*f,y:foe.y+Math.sin(a)*reach*f};
      }));
    }).filter(p=>terrain.elevation(p)===0);
    const {ramps,platform}=terrain.highland!;
    const raised=[
      ...ramps.flatMap(r=>[.25,.5,.75].flatMap(u=>[.32,.55,.78].map(v=>({x:r.x+r.width*u,y:r.y+r.height*v})))),
      ...[.12,.25,.38,.5,.62,.75,.88].flatMap(u=>[.12,.28,.44,.56,.72,.88].map(v=>
        ({x:platform.x+platform.width*u,y:platform.y+platform.height*v}))),
    ].filter(p=>terrain.elevation(p)>0);
    let probe=0;
    const shortlist=(points:readonly Point[])=>points.flatMap(p=>{
      if(!terrain.isFree(p,bow.stats.radius) || stalled && old?.spot && gap(p,old.spot)<bow.stats.radius*3) return [];
      const shots=foes.filter(e=>legal(bow,p,e,terrain));
      if(!shots.length)return [];
      const busy=index.nearby(p.x,p.y,bow.stats.radius*4,bow.team).filter(u=>u.squad!==bow.squad&&u.hp>0).length+
        index.nearby(p.x,p.y,bow.stats.radius*4,bow.team===0?1:0).filter(u=>u.hp>0).length;
      return [{spot:p,target:shots[0],penalty:busy*bow.stats.radius*2-Math.min(6,shots.length)*bow.stats.radius}];
    }).sort((a,b)=>gap(a.spot,center)+a.penalty-gap(b.spot,center)-b.penalty);
    const choose=(points:readonly Point[])=>{
      let best:AdvanceAim|undefined, cost=Infinity, checked=0;
      for(const p of shortlist(points)) {
        if(gap(p.spot,center)+p.penalty>=cost || checked>=10)break;
        checked++;
        const route=march.preview(group,p.spot,terrain,probe++,decisions);
        if(!route || route.distance+p.penalty>=cost)continue;
        cost=route.distance+p.penalty;
        best={...p,route,at:time+.45,revision,stationarySince:time};
      }
      return best;
    };
    const flat=choose(ground);
    const high=flat && flat.route!.distance<=reach ? undefined : choose(raised);
    // Prefer any nearby verified ground shot. A long detour around a cliff is
    // not a reasonable ground shot when a much shorter legal ascent exists.
    const aim=flat && (!high || flat.route!.distance<=high.route!.distance+reach*.5) ? flat :
      high ?? {at:time+.45,revision,stationarySince:time};
    this.advancingAims.set(group.squad.id,aim);
    return {aim,shooting};
  }

  settleLane(unit: Soldier, waypoint:Point|undefined, terrain:BattleTerrain,index:SpatialIndex,time:number):Point|undefined {
    const level=terrain.elevation(unit), radius=unit.stats.radius;
    if(level>0&&level!==terrain.highland!.height)return undefined;
    const old=this.laneAims.get(unit.id),revision=terrain.navigation.revision;
    if(old?.spot && old.target && old.revision===revision && legal(unit,old.spot,old.target,terrain) &&
        terrain.canMove(unit,old.spot,radius) && gap(unit,old.spot)>radius*.5) return old.spot;
    if(old?.revision===revision&&time<old.at)return undefined;
    if(waypoint&&gap(unit,waypoint)>radius*1.5)return undefined;
    const offset=radius*18;
    const enemies=index.nearby(unit.x,unit.y,terrain.attackRange(unit)+offset,unit.team===0?1:0)
      .filter(v=>v.hp>0).sort((a,b)=>gap(a,unit)-gap(b,unit)||a.id-b.id).slice(0,24);
    const first=enemies[0];
    let result:Aim={revision,at:time+.45};
    if(first) {
      const normal=Math.atan2(first.y-unit.y,first.x-unit.x);
      for(const stride of [4,8,12,18]) {
        for(const turn of [0,-1,1,-2,2,-3,3]) {
          const a=normal+turn*Math.PI/6,p={x:unit.x+Math.cos(a)*radius*stride,y:unit.y+Math.sin(a)*radius*stride};
          if(terrain.elevation(p)!==level||!terrain.canMove(unit,p,radius)||
              index.nearby(p.x,p.y,radius*2,unit.team).some(v=>v.id!==unit.id&&v.hp>0&&gap(v,p)<radius+v.stats.radius))continue;
          const target=enemies.find(v=>legal(unit,p,v,terrain));
          if(target) {result={...result,spot:p,target};break;}
        }
        if(result.spot)break;
      }
    }
    this.laneAims.set(unit.id,result);
    return result.spot;
  }

  ground(group:SquadPosition,opponents:readonly SquadPosition[],terrain:BattleTerrain,time:number):Aim {
    const old=this.groundAims.get(group.squad.id);
    const revision=terrain.navigation.revision;
    if(old && old.revision===revision && time<old.at && (old.target?.hp??1)>0) return old;
    const units=group.living, bow=units[0];
    const center=units.reduce((p,u)=>({x:p.x+u.x/units.length,y:p.y+u.y/units.length}),{x:0,y:0});
    const reach=terrain.attackRange({...bow,...center});
    const clearance=Math.max(...units.map(u=>Math.abs(u.slotX)+u.stats.radius));
    const foes=opponents.slice().sort((a,b)=>gap(a,center)-gap(b,center)).slice(0,6)
      .flatMap(p=>p.living.slice().sort((a,b)=>gap(a,center)-gap(b,center)).slice(0,4));
    const probes=foes.flatMap(foe=>{
      const normal=Math.atan2(center.y-foe.y,center.x-foe.x);
      return [0,1,-1,2,-2,3,-3,4,-4,5,-5,6].flatMap(turn=>[.76,.55,.9].map(f=>{
        const angle=normal+turn*Math.PI/6;
        return {x:foe.x+Math.cos(angle)*reach*f,y:foe.y+Math.sin(angle)*reach*f};
      }));
    });
    let result:Aim={revision,at:time+.45},best=Infinity;
    for(const p of probes) {
      if(terrain.elevation(p)!==0 || !terrain.isFree(p,clearance))continue;
      const shots=foes.filter(e=>legal(bow,p,e,terrain));
      if(!shots.length)continue;
      const cost=gap(center,p)+(terrain.canMove(center,p,clearance)?0:reach)-
        Math.min(6,shots.length)*bow.stats.radius+(old?.target?.hp && old.spot ? Math.min(36,gap(p,old.spot)*.12) : 0);
      if(cost<best) {
        best=cost;
        result={...result,spot:p,target:shots[0]};
      }
    }
    this.groundAims.set(group.squad.id,result);
    return result;
  }

  relocate(unit:Soldier,terrain:BattleTerrain,index:SpatialIndex,time:number,revalidate=false):Point|undefined {
    const old=this.garrisonAims.get(unit.id),revision=terrain.navigation.revision;
    if(old && old.revision===revision && time<old.at && (old.target?.hp??1)>0 &&
      (!revalidate || !old.spot || !old.target || legal(unit,old.spot,old.target,terrain))) return old.spot;
    if(old?.spot && old.target && legal(unit,old.spot,old.target,terrain) &&
        terrain.canMove(unit,old.spot,unit.stats.radius) && gap(unit,old.spot)>unit.stats.radius) return old.spot;
    const { platform,height }=terrain.highland!;
    const reach=terrain.attackRange(unit), radius=unit.stats.radius;
    const enemies=index.nearby(unit.x,unit.y,reach+Math.hypot(platform.width,platform.height),unit.team===0?1:0)
      .filter(v=>v.hp>0).sort((a,b)=>gap(a,unit)-gap(b,unit)||a.id-b.id).slice(0,24);
    const stride=Math.max(16,4*radius), inset=radius+1;
    let result:Aim={revision,at:time+.4},best=Infinity;
    for(let x=platform.x+inset;x<=platform.x+platform.width-inset;x+=stride) {
      for(let y=platform.y+inset;y<=platform.y+platform.height-inset;y+=stride) {
        const p={x,y}, d=gap(unit,p);
        if(d>best || terrain.elevation(p)!==height || !terrain.canMove(unit,p,radius))continue;
        const target=enemies.find(v=>legal(unit,p,v,terrain));
        if(!target)continue;
        const busy=index.nearby(x,y,2*radius,unit.team).some(v=>v.id!==unit.id && gap(v,p)<radius+v.stats.radius) ||
          [...this.garrisonAims.entries()].some(([id,v])=>id!==unit.id&&v.at>=time&&v.spot&&gap(p,v.spot)<radius*2);
        const cost=d+(busy?stride*2:0);
        if(cost>=best)continue;
        best=cost;
        result={...result,target,spot:p};
      }
    }
    this.garrisonAims.set(unit.id,result);
    return result.spot;
  }
}
