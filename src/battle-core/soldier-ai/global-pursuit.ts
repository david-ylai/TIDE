import type { Point, Soldier } from "../domain";
import type { RegimentCommand } from "../regiment-formation";
import type { BattleRules } from "../rules";
import type { SquadPosition } from "../squad-tactics";
import type { BattleTerrain } from "../terrain";

type Goal = { foe:Soldier; path?:Point[] };
type Watch = Point & { since:number; goal?:Goal; objective?:number };
const gap = (u:Point,v:Point) => Math.hypot(u.x-v.x,u.y-v.y);

// Battle-local movement goals only. The combat lock remains range/LOS limited.
export class GlobalPursuit {
  private readonly watch = new Map<number,Watch>();
  constructor(private readonly rules:BattleRules) {}

  update(positions:readonly SquadPosition[],commands:ReadonlyMap<string,RegimentCommand>,
    terrain:BattleTerrain,time:number) {
    for(const c of commands.values()) c.pursuit?.clear();
    if(terrain.highland) return;
    const live=new Set(positions.map(p=>p.squad.id));
    const tick=Math.round(time*this.rules.balance.hz);
    for(const {squad,living} of positions) {
      const c=squad.regimentId && commands.get(squad.regimentId);
      if(!c) continue;
      if(c.standby || squad.holdArea || terrain.passages?.squads.has(squad.id) ||
        living.some(u=>u.garrison || u.hero || u.followThrough || u.recharge ||
          u.kind==="cavalry" && !u.chargeSpent && (c.flankManeuver?.mountedApproach || c.mountedContact))) {
        // Preserve the last front across the transition from tail to independent pursuit.
        if(this.rules.soldierAI?.cavalryLanes && c.mountedContact?.retainMarch)
          this.watch.set(squad.id,{x:squad.x,y:squad.y,since:time,objective:c.targetSquad});
        else this.watch.delete(squad.id);
        continue;
      }
      const center={x:0,y:0};
      for(const u of living) { center.x+=u.x/living.length; center.y+=u.y/living.length; }
      let w=this.watch.get(squad.id);
      if(!w) {
        w={...center,since:time,objective:c.targetSquad};
        this.watch.set(squad.id,w);
      }
      const lost=w.objective!==undefined && !live.has(w.objective);
      w.objective=c.targetSquad;
      const small=living.length<=3;
      if(living.some(u=>u.attackAt>=0) && !lost) {
        w.goal=undefined;
        w.since=time;
        Object.assign(w,center);
        continue;
      }
      if(!w.goal && !(small && lost)) {
        if(gap(center,w)>=this.rules.balance.stuckProgress) {
          Object.assign(w,center);
          w.since=time;
        }
        if(time-w.since < (small ? .35 : .75)-1e-8) continue;
      }
      const assigned=this.rules.soldierAI?.armyAllocation ?
        c.chaseOwner??c.reliefTarget??(c.armyTarget===c.targetSquad ? c.armyTarget : undefined) : undefined;
      if(!w.goal || w.goal.foe.hp<=0 || time-w.since>=.5 ||
          assigned!==undefined && w.goal.foe.squad!==assigned) {
        w.since=time;
        const preferred=assigned===undefined?undefined:positions.filter(p=>p.squad.id===assigned);
        w.goal=(preferred && this.choose(center,squad.id,living[0],preferred,terrain)) ??
          this.choose(center,squad.id,living[0],positions,terrain);
      }
      if(!w.goal) continue;
      const {foe,path}=w.goal;
      // Leave the local front and its supporting ranks under normal control.
      if(living.some(u=>gap(u,foe)<=Math.max(small ? 0 : u.stats.radius*14,terrain.attackRange(u)+foe.stats.radius))) {
        w.goal=undefined;
        w.since=time;
        continue;
      }
      for(const u of living) if(u.stats.speed>0 && (u.control?.untilTick??0)<=tick && (u.castUntil??0)<=time)
        (c.pursuit??=new Map()).set(u.id,path && !terrain.canMove(u,foe,u.stats.radius)
          ? terrain.navigation.waypoint(u,path,u.stats.radius) : {x:foe.x,y:foe.y});
    }
  }

  private choose(center:Point,id:number,lead:Soldier,positions:readonly SquadPosition[],terrain:BattleTerrain) {
    const radius=lead.stats.radius;
    const origin=terrain.isFree(center,radius) ? center : lead;
    let best:Goal|undefined, distance=Infinity;
    for(const p of positions) if(p.squad.team!==lead.team) for(const v of p.living) {
      const d=gap(center,v);
      if(d>distance || d===distance && best && best.foe.id<v.id) continue;
      const path=terrain.canMove(origin,v,radius) ? undefined :
        terrain.navigation.route("pursuit:"+id,origin,v,radius,undefined,v.id,true);
      if(path && !path.length) continue;
      best={foe:v,path}; distance=d;
    }
    return best;
  }
}
