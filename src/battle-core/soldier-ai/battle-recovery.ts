import type { Point,Soldier } from "../domain";
import type { GameplayEvent } from "../events";
import type { SquadPosition } from "../squad-tactics";
import type { RegimentCommand } from "../regiment-formation";
import type { BattleTerrain } from "../terrain";
import type { ContactPlanner } from "../contact-line";
import type { SoldierStore } from "../soldier-store";

const point=({x,y}:Point)=>({x,y});
const dist=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y);
export function limits(u:Soldier,n:number){
  if(n<=3 || u.kind==="cavalry" && !u.chargeSpent)return [2,4,7];
  if(u.kind==="cavalry")return [3,6,10];
  return u.meleeStyle==="sword"?[3,6,12]:[4,8,15];
}
export function loosen(n:number,total:number){
  return n===1?3:n<=3 || n<total*.3?2:n<total*.6?1:0;
}
type Sample={from:Point;dx:number;dy:number;tick:number};
class Watch {
  idle=0;
  stage=0;
  relaxation=0;
  wait?:string;
  samples:Sample[]=[];
  anchor:Point;
  banned?:Point;
  until=0;
  goal?:Point;
  foe?:number;
  retry=0;
  revision=-1;
  destination?:Point;
  lastLock?:Point;
  direction?:Point;
  lockId?:number;
  // Renew only when the body actually closes on the same waypoint.
  routeBest=Infinity;
  routeProgress=0;
  unreachable=false;
  constructor(u:Soldier){this.anchor=point(u);}
  motion(u:Soldier,tick:number){
    const a=u.intendedTravel,dx=u.x-u.prevX,dy=u.y-u.prevY;
    while(this.samples.length && this.samples[0].tick<=tick-10)this.samples.shift();
    if(!a || !u.moving || dx*a.x+dy*a.y<=0)return false;
    this.samples.push({from:{x:u.prevX,y:u.prevY},dx,dy,tick});
    let turns=0;
    for(let i=1;i<this.samples.length;i++){
      const b=this.samples[i-1],c=this.samples[i];
      if(b.dx*c.dx+b.dy*c.dy<-.6*Math.hypot(b.dx,b.dy)*Math.hypot(c.dx,c.dy))turns++;
    }
    if(turns>=3 && dist(u,this.samples[0].from)<u.stats.radius){
      this.until=tick+8;
      this.samples=[];
      return false;
    }
    if(dist(u,this.anchor)<u.stats.radius*.5)return false;
    this.anchor=point(u);
    return true;
  }
}
export const routeBudget=12;
export class BattleRecovery {
  constructor(private readonly mountedRecovery=false,private readonly coordinatedPursuit=false){}
  private watches=new Map<number,Watch>();
  private hits=new Set<number>();
  private pushed=new Set<number>();
  private queue=new Map<number,number>();
  private quiet=0;
  private audit?:{tick:number;blocked:number[];pending:number[]};
  private outcome=false;
  private samples:number[]=[];
  private ready=new Set<number>();
  private impacts=new Map<number,{round:number;victim:number;second:boolean}>();
  private engaged=new Set<number>();
  private damageByRole:Record<string,number>={};
  private stats={
    overall:{ticks:0,damage:0,deaths:0,firstHitTick:0},
    cavalry:{ready:0,impacts:0,blocked:0,firstHits:0,secondHits:0,repeatRounds:0,
      chargeDamage:0,diedBeforeImpact:0},
    ai:{corrections:0,replans:0,reviews:0,reversals:0,noRoute:0,diagnoses:0,longestQuiet:0},
    performance:{unitChecks:0,routeQueries:0,plans:0,peakPlans:0,peakQueue:0,maxDelay:0}
  };
  measure(ms:number){this.samples.push(ms);}
  record(e:GameplayEvent,store:SoldierStore){
    const {overall,cavalry}=this.stats;
    const source=e.sourceId===null?undefined:store.get(e.sourceId);
    const target=e.targetId===null?undefined:store.get(e.targetId);
    if(e.type==="damage" && e.amount>0){
      this.outcome=true;
      this.stats.overall.damage+=e.amount;
      overall.firstHitTick ||= e.tick;
      if(source){
        this.hits.add(source.id);
        this.engaged.add(source.squad);
        const key="damage_"+source.team+"_"+(source.meleeStyle??source.kind);
        this.damageByRole[key]=(this.damageByRole[key]??0)+e.amount;
        if(e.observation?.charge && source.kind==="cavalry")cavalry.chargeDamage+=e.amount;
      }
    }
    if(e.type==="death"){
      overall.deaths++;
      if(target?.kind==="cavalry" && !this.impacts.has(target.id))cavalry.diedBeforeImpact++;
    }
    if(e.type==="knockback" && e.targetId!==null)this.pushed.add(e.targetId);
    if(e.type==="chargeReady" && source){
      cavalry.ready++;
      this.ready.add(source.id);
    }
    if(e.type==="chargeImpact" && source && target){
      const last=this.impacts.get(source.id),round=source.chargeRound??1;
      if(!last || last.round!==round){
        this.impacts.set(source.id,{round,victim:target.id,second:false});
        cavalry.firstHits++;
        if(last)cavalry.repeatRounds++;
      }else if(!last.second && last.victim!==target.id){
        last.second=true;
        cavalry.secondHits++;
      }
      cavalry.impacts=cavalry.firstHits+cavalry.secondHits;
    }
    if(e.type==="chargeBlocked")this.stats.cavalry.blocked++;
  }
  export(format:"json"|"csv",units:readonly Soldier[]=[],hz=20){
    const ordered=this.samples.slice().sort((a,b)=>a-b);
    const pct=(p:number)=>ordered[Math.ceil(p*ordered.length)-1]??null;
    const byRole:Record<string,number>={};
    let survivors=0;
    for(const u of units){
      const key=u.team+"_"+(u.meleeStyle??u.kind);
      byRole["initial_"+key]=(byRole["initial_"+key]??0)+1;
      byRole["alive_"+key]=(byRole["alive_"+key]??0)+Number(u.hp>0);
      if(u.hp>0)survivors++;
    }
    const {overall,cavalry,ai,performance}=this.stats;
    const report={
      overall:{...overall,seconds:overall.ticks/hz,initial:units.length,survivors,
        squadsDealingDamage:this.engaged.size,...byRole,...this.damageByRole},
      cavalry:{...cavalry,readyRiders:this.ready.size,impactRiders:this.impacts.size,
        secondHitRate:cavalry.firstHits?cavalry.secondHits/cavalry.firstHits:null,
        damageShare:overall.damage?cavalry.chargeDamage/overall.damage:null},
      ai,performance:{...performance,measuredTicks:ordered.length,
        meanMs:ordered.length?ordered.reduce((a,b)=>a+b,0)/ordered.length:null,
        p95Ms:pct(.95),p99Ms:pct(.99),maxMs:pct(1)}
    };
    if(format==="json")return JSON.stringify(report);
    return ["category,metric,value",...Object.entries(report).flatMap(([category,row])=>
      Object.entries(row).map(([key,value])=>[category,key,value].join(",")))].join("\n");
  }
  inspect(id:number){
    const w=this.watches.get(id);
    if(w)return {idle:w.idle,stage:w.stage,wait:w.wait,relaxation:w.relaxation,
      goal:w.goal && point(w.goal),target:w.foe,excludedUntil:w.until,unreachable:w.unreachable,quiet:this.quiet,audit:this.audit};
  }
  goal(id:number){return this.watches.get(id)?.goal;}
  stale(id:number){const w=this.watches.get(id);return this.quiet===40 && !!w && w.stage>=2 && !w.wait;}
  reject(id:number,p:Point,tick:number){
    const w=this.watches.get(id);
    return !!w && (w.until>tick && !!w.banned && dist(p,w.banned)<1);
  }
  update(groups:readonly SquadPosition[],commands:ReadonlyMap<string,RegimentCommand>|undefined,
      lines:ContactPlanner|undefined,store:SoldierStore,terrain:BattleTerrain,tick:number,time:number,
      lethal:ReadonlySet<number>|undefined,controlled:(u:Soldier)=>boolean,strike:(u:Soldier,v:Soldier)=>boolean){
    const {ai,performance:perf}=this.stats;
    this.stats.overall.ticks=tick;
    let progress=this.outcome;
    const jobs=new Map<number,Soldier[]>();
    const live=new Set(groups.filter(p=>p.living.length).map(p=>p.squad.id));
    const teams=this.mountedRecovery?new Map(groups.map(p=>[p.squad.id,p.squad.team])):undefined;
    for(const [id] of this.watches)if((store.get(id)?.hp??0)<=0)this.watches.delete(id);
    for(const p of groups)for(const u of p.living){
      perf.unitChecks++;
      const w=this.watches.get(u.id)??new Watch(u);
      this.watches.set(u.id,w);
      const cmd=u.regimentId?commands?.get(u.regimentId):undefined;
      const line=lines?.get(u.id),lock=store.get(u.target);
      const valid=lock && lock.hp>0 && lock.team!==u.team;
      const near=valid && strike(u,lock);
      const front=cmd?.targetSquad!==undefined && live.has(cmd.targetSquad);
      const hit=this.hits.has(u.id),forced=controlled(u)||this.pushed.has(u.id);
      w.wait=forced?"control":u.attackAt>=0 && (store.get(u.attackTarget)?.hp??0)>0?"windup":
        near && u.cooldown>time?"cooldown":valid && lethal?.has(u.target)?"projectile":
        terrain.passages?.goals.has(u.id)?"passage":cmd?.bracing && front?"brace":
        cmd?.chaseReserve?.has(u.id) && cmd.chaseOwner!==undefined && live.has(cmd.chaseOwner)?"pursuit-reserve":
        front && (cmd?.standby || cmd?.waiting) && this.quiet<40?"reserve":undefined;
      if(valid && w.lastLock && w.lockId===u.target){
        const delta={x:lock.x-w.lastLock.x,y:lock.y-w.lastLock.y};
        if(w.direction && delta.x*w.direction.x+delta.y*w.direction.y<0)w.samples=[];
        w.direction=delta;
      }else w.direction=undefined;
      w.lockId=u.target;
      w.lastLock=valid?point(lock):undefined;
      if(forced || hit || near){
        w.samples=[];
        w.anchor=point(u);
      }
      const moved=!forced && !near && w.motion(u,tick);
      if(w.until===tick+8){
        ai.reversals++;
        w.banned=point(line?.reservation??line?.point??w.goal??u);
        w.goal=undefined;
        w.retry=0;
      }
      if(w.goal && !forced && u.moving && u.intendedTravel){
        const from={x:u.prevX,y:u.prevY},a=u.intendedTravel;
        const remaining=dist(u,w.goal);
        const gain=Math.min(w.routeBest,dist(from,w.goal))-
          Math.max(remaining,dist({x:from.x+a.x,y:from.y+a.y},w.goal));
        w.routeProgress+=Math.max(0,gain);
        w.routeBest=Math.min(w.routeBest,remaining);
      }
      if(hit || moved || w.routeProgress>=u.stats.radius*.5){
        w.routeProgress=0;
        progress=true;
        w.idle=w.stage=0;
        w.unreachable=false;
      }else if(!w.wait)w.idle++;
      const [first,second,last]=limits(u,p.living.length);
      w.relaxation=Math.max(loosen(p.living.length,p.squad.members.length),this.quiet>=60?2:0);
      // Count stalled steps even while the regiment owns the correction.
      // Expired orders and the seventh stalled step go through full review.
      if(this.mountedRecovery && !w.wait && !near && !u.followThrough && !u.coast &&
          u.kind==="cavalry" && !u.chargeSpent && front && cmd?.targetSquad!==undefined &&
          teams?.get(cmd.targetSquad)!==u.team && w.idle<last && w.until<=tick &&
          (cmd.flankManeuver?.mountedApproach && cmd.flankManeuver.phase==="march" ||
           cmd.mountedContact?.retainMarch && cmd.mountedContact.until>time)){
        w.wait="mounted-approach";
      }
      const protectedOrder=w.wait || near || u.coast || u.followThrough || p.squad.holdArea ||
        u.garrison || !u.stats.speed || terrain.passages?.squads.has(u.squad);
      const foe=w.foe===undefined?undefined:store.get(w.foe);
      if(w.revision!==terrain.navigation.revision || (foe && w.destination && dist(foe,w.destination)>foe.stats.radius)){
        w.goal=w.destination=undefined;
        w.foe=undefined;
        w.retry=0;
        w.revision=terrain.navigation.revision;
      }
      if(this.quiet===20 && !valid && u.target>=0 && !protectedOrder)u.thinkAt=0;
      if(this.quiet===40 && !protectedOrder){w.retry=0;u.thinkAt=0;u.avoidance=undefined;}
      if(protectedOrder || !foe || foe.hp<=0 || tick>=w.retry || (w.goal && !terrain.canMove(u,w.goal,u.stats.radius))){
        w.goal=undefined;
        w.routeProgress=0;
        if(foe && foe.hp<=0){w.retry=0;w.foe=w.destination=undefined;}
      }
      if(protectedOrder)continue;
      const stage=w.idle>=last?3:w.idle>=second?2:w.idle>=first?1:0;
      if(stage>w.stage){
        w.stage=stage;
        if(stage===1)ai.corrections++;
        if(stage===2)ai.replans++;
        if(stage===3)ai.reviews++;
        if(!valid || line?.reason || w.until>tick || this.quiet>=20){
          u.thinkAt=0;
          u.avoidance=undefined;
        }
      }
      if((stage<3 && this.quiet<100) || tick<w.retry || w.goal)continue;
      if(this.quiet<60 && w.until<=tick && (front && !line?.reason && w.relaxation<2 ||
          valid && dist(u,lock)<terrain.attackRange(u)+u.stats.radius*4))continue;
      if(!this.queue.has(u.squad))this.queue.set(u.squad,tick);
      if(!jobs.has(u.squad))jobs.set(u.squad,[]);
      jobs.get(u.squad)!.push(u);
    }
    this.quiet=progress?0:this.quiet+1;
    ai.longestQuiet=Math.max(ai.longestQuiet,this.quiet);
    if(this.quiet===160){
      ai.diagnoses++;
      this.audit={tick,blocked:[...this.watches].filter(([,w])=>w.unreachable).map(([id])=>id),
        pending:[...this.queue.keys()]};
    }
    this.hits.clear();
    this.pushed.clear();
    this.outcome=false;
    for(const id of this.queue.keys())if(!jobs.has(id))this.queue.delete(id);
    perf.peakQueue=Math.max(perf.peakQueue,this.queue.size);
    const due=[...this.queue].sort(([a,x],[b,y])=>x-y || a-b).slice(0,routeBudget);
    perf.peakPlans=Math.max(perf.peakPlans,due.length);
    for(const [id,since] of due){
      this.queue.delete(id);
      perf.maxDelay=Math.max(perf.maxDelay,tick-since);
      perf.plans++;
      const units=jobs.get(id)!,lead=units[0],r=lead.stats.radius;
      const command=lead.regimentId?commands?.get(lead.regimentId):undefined;
      const assigned=command?.chaseOwner??(this.coordinatedPursuit?command?.reliefTarget:undefined);
      const enemies=groups.filter(p=>p.squad.team!==lead.team && p.living.length)
        .sort((a,b)=>Number(b.squad.id===assigned)-Number(a.squad.id===assigned)||dist(lead,a)-dist(lead,b)||a.squad.id-b.squad.id);
      for(const u of units){
        const w=this.watches.get(u.id)!;
        w.retry=tick+7+id%4;
        w.unreachable=true;
      }
      // A shared path may not fit a separated survivor. Try the next front
      // for the unresolved units, without replacing already validated goals.
      let remaining=units.length;
      for(const p of enemies){
        const v=p.living.reduce((a,b)=>dist(lead,b)<dist(lead,a)?b:a);
        const direct=terrain.canMove(lead,v,r);
        if(!direct)perf.routeQueries++;
        const path=direct?[point(v)]:
          terrain.navigation.route("recover:"+id,lead,v,r,undefined,v.id,true);
        if(!path.length)continue;
        for(const u of units){
          const w=this.watches.get(u.id)!;
          if(w.goal)continue;
          const goal=terrain.canMove(u,v,u.stats.radius)?point(v):terrain.navigation.waypoint(u,path,u.stats.radius);
          if(dist(u,goal)<1e-6 || !terrain.canMove(u,goal,u.stats.radius) || this.reject(u.id,goal,tick))continue;
          w.goal=point(goal);
          w.routeBest=dist(u,goal);
          remaining--;
          w.foe=v.id;
          w.destination=point(v);
          w.unreachable=false;
        }
        if(!remaining)break;
      }
      if(units.every(u=>this.watches.get(u.id)!.unreachable))ai.noRoute++;
    }
  }
}
