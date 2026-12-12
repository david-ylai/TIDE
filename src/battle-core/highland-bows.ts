import type { Point,Soldier } from "./domain";
import type { BattleTerrain } from "./terrain";
import type { SpatialIndex } from "./spatial-index";
import type { SquadPosition } from "./squad-tactics";

const gap=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y);
const legal=(u:Soldier,p:Point,foe:Soldier,terrain:BattleTerrain)=>foe.hp>0 &&
  gap(p,foe)<=terrain.attackRange({...u,...p})+foe.stats.radius && terrain.canArrowTravel(p,foe);

type Aim={at:number; revision:number; target?:Soldier; spot?:Point};

export class HighlandBows {
  private readonly groundAims=new Map<number,Aim>();
  private readonly garrisonAims=new Map<number,Aim>();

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

  relocate(unit:Soldier,terrain:BattleTerrain,index:SpatialIndex,time:number):Point|undefined {
    const old=this.garrisonAims.get(unit.id),revision=terrain.navigation.revision;
    if(old && old.revision===revision && time<old.at && (old.target?.hp??1)>0) return old.spot;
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
