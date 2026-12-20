import type { Point, Soldier } from "../domain";
import type { LineOrder } from "../contact-line";
import type { RegimentCommand } from "../regiment-formation";
import type { SpatialIndex } from "../spatial-index";
import type { SquadPosition } from "../squad-tactics";
import type { BattleTerrain } from "../terrain";
import { bodyPathClear } from "../contact-space";
import { frontLimits } from "./ai-config";

type Style = keyof typeof frontLimits;
const style = (u:Soldier):Style => u.kind==="cavalry" ? "mounted" :
  u.kind==="spearman" ? "pike" : u.meleeStyle==="shield" ? "shield" : "sword";
const distance=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y);
const copy=(u:Point)=>({x:u.x,y:u.y});
const dot=(u:Point,f:Point)=>u.x*f.x+u.y*f.y;
const order = {shield:["shield","sword","pike"],sword:["sword","shield","pike"],pike:["pike","sword","shield"]};
type Seat = {
  unit: Soldier; at: Point; axis: Point; last: number; displaced?: number;
  backup?: number; since?: number; remaining?: number;
};
export interface FrontRecord {
  owner:number; squad:number; backup?:number; tick:number;
  state:"watch"|"approach"|"vacant"|"assigned"|"arrived"|"blocked"|"recover";
  point:Point; quota:number; cross:boolean;
}

export function reserveCount(front:number, own:number, foes:number, critical:number) {
  if(!foes || (foes<=2 && own>=foes*2)) return 0;
  const share=critical>=2 ? 1 : own>foes*1.25 ? .25 : own<foes*.8 ? .75 : .5;
  return Math.ceil(front*share);
}

// Bounds are measured from a live contact, never from the original deployment.
export function boundedFront(u:Soldier, origin:Point, goal:Point, f:Point, median:number) {
  const [lateral,advance,retreat]=frontLimits[style(u)], size=2*u.stats.radius;
  const s={x:-f.y,y:f.x};
  const x=Math.max(-lateral*size,Math.min(lateral*size,dot(goal,s)-dot(origin,s)));
  const line=Math.max(0,median+advance*size-dot(origin,f));
  const y=Math.max(-retreat*size,Math.min(line,advance*size,dot(goal,f)-dot(origin,f)));
  return {x:origin.x+s.x*x+f.x*y,y:origin.y+s.y*x+f.y*y};
}

/** One instance per side and battle. Seats retain the last confirmed contact
 * through a casualty, even when the rank planner has already changed rows. */
export class FrontRank {
  private seats=new Map<number,Seat>();
  private records:FrontRecord[]=[];
  private idle=new Map<number,number>();
  private reserves=new Set<number>();
  private protectedIds=new Set<number>();
  inspect() { return this.records.map(r=>({...r,point:copy(r.point)})); }
  reserved(id:number) { return this.reserves.has(id); }
  protected(id:number) { return this.protectedIds.has(id); }
  reset() { this.reserves.clear();this.seats.clear();this.records=[];this.idle.clear();this.protectedIds.clear(); }

  update(groups:readonly SquadPosition[], commands:ReadonlyMap<string,RegimentCommand>,
    axes:ReadonlyMap<number,Point>, ready:ReadonlySet<number>, orders:Map<number,LineOrder>,
    terrain:BattleTerrain,index:SpatialIndex,tick:number,soft:number,lethal?:ReadonlySet<number>) {
    this.records=[];
    this.protectedIds.clear();
    const bySquad=new Map(groups.map(g=>[g.squad.id,g]));
    const live=groups.flatMap(g=>g.living);
    const free=(u:Soldier)=>{
      const c=u.regimentId ? commands.get(u.regimentId) : undefined;
      return u.hp>0 && !u.garrison && !u.hero && u.stats.speed>0 && !c?.standby &&
        !c?.chaseReserve?.has(u.id) && !c?.pursuit?.has(u.id) && !c?.joiningZone &&
        c?.flankManeuver?.phase!=="march" && !u.recharge && !u.followThrough;
    };
    const fronts=new Map<number,Soldier[]>();
    const deadlines=new Set<number>();
    for(const u of live) {
      if(!free(u)) continue;
      const f=axes.get(u.squad), line=orders.get(u.id);
      if(ready.has(u.id) || u.attackAt>=0 || u.preparingPike || u.brace) {
        this.idle.delete(u.id);
        if(f) this.protectedIds.add(u.id);
      } else if(line?.reason || !line) {
        const since=this.idle.get(u.id)??tick;
        this.idle.set(u.id,since);
        if(tick-since>=frontLimits[style(u)][3]) deadlines.add(u.id);
      } else this.idle.delete(u.id);
      if(!f || !ready.has(u.id) || line?.stage!=="engage" || line.wing ||
          line.role==="pike" || line.row>1 || (u.kind==="cavalry" && !u.chargeSpent)) continue;
      const arr=fronts.get(u.squad)??[];
      arr.push(u);
      fronts.set(u.squad,arr);
      const prior=this.seats.get(u.id);
      if(!prior || dot(prior.axis,f)<.7) this.seats.set(u.id,{unit:u,at:copy(u),axis:copy(f),last:tick});
      else if((u.control?.untilTick??0)<=tick && distance(prior.at,u)<=2*u.stats.radius) {
        prior.last=tick;
        prior.at=copy(u);
        prior.axis=copy(f);
        prior.displaced=undefined;
      }
    }
    const quota=new Map<number,number>(), safe=new Set<number>(), medians=new Map<number,number>();
    const routed=new Set<number>();
    for(const g of groups) {
      const id=g.squad.id, f=axes.get(id), row=fronts.get(id)??[];
      if(!f || !row.length) continue;
      const depth=row.map(u=>dot(u,f)).sort((a,b)=>a-b);
      medians.set(id,depth[Math.floor(depth.length/2)]);
      const critical=row.filter(u=>u.hp<u.stats.hp*.2 || lethal?.has(u.id)).length;
      const foes=new Set<number>();
      for(const u of row) for(const v of index.nearby(u.x,u.y,u.stats.radius*8,u.team===0?1:0))
        if(v.hp>0 && distance(u,v)<=u.stats.radius*8 && terrain.canAttack(u,v,false)) foes.add(v.id);
      const count=reserveCount(row.length,g.living.length,foes.size,critical);
      quota.set(id,count);
      if(!count) routed.add(id);
      if(!critical && row.every(u=>u.hp>=u.stats.hp*.4) && g.living.length>row.length+count &&
        g.living.length>=foes.size) safe.add(id);
    }

    // Keep a local rear pool without stealing an active approach or a pike pocket.
    // A reserve may still attack. Only a concrete vacancy overrides its idle order.
    const pool=new Set<number>();
    const available=(v:Soldier)=>{
      const line=orders.get(v.id);
      return free(v) && (v.kind==="infantry" || v.kind==="spearman") && !ready.has(v.id) &&
        v.attackAt<0 && !v.brace && !v.preparingPike && (v.control?.untilTick??0)<=tick &&
        (v.castUntil??0)*20<=tick && !line?.reengaging && line?.role!=="pike" &&
        (!line || line.role==="reserve" || line.role==="screenedReserve" || !!line.reason ||
          !line.pressure && !line.reservation && !v.moving && line.row>=2);
    };
    for(const g of groups) {
      const id=g.squad.id,count=quota.get(id)??0;
      if(!count) continue;
      const row=fronts.get(id)!, axis=axes.get(id)!;
      const cost=(u:Soldier)=>Math.min(...row.map(v=>distance(u,v)))/u.stats.radius-
        Number(this.reserves.has(u.id))-Number(deadlines.has(u.id));
      for(const u of g.living.filter(v=>available(v) && dot(v,axis)<medians.get(id)!-v.stats.radius).sort((a,b)=>cost(a)-cost(b)||a.id-b.id).slice(0,count))
        pool.add(u.id);
    }
    this.reserves=pool;
    const used=new Set<number>(), slots:{point:Point;radius:number}[]=[];
    const expired=new Set<number>();
    const urgent=(a:Seat)=>a.unit.hp<=0 ? 0 : lethal?.has(a.unit.id) ? 1 : 2+a.unit.hp/a.unit.stats.hp;
    const seats=[...this.seats.values()].sort((a,b)=>urgent(a)-urgent(b)||a.unit.id-b.unit.id);
    for(const seat of seats) {
      const u=seat.unit,id=u.squad,g=bySquad.get(id),f=axes.get(id)??seat.axis;
      const alive=u.hp>0, size=u.stats.radius*2;
      // A voluntary advance is not a knockback. An abandoned contact expires.
      const retreat=dot(seat.at,f)-dot(u,f);
      const lost=!alive || retreat>size || (u.control?.untilTick??0)>tick+4;
      if(alive && !lost && distance(u,seat.at)>size) {
        this.seats.delete(u.id);
        continue;
      }
      const count=quota.get(id)??1;
      const report=(state:FrontRecord["state"],v?:Soldier)=>{
        this.records.push({owner:u.id,squad:id,tick,state,backup:v?.id,point:copy(seat.at),quota:count,cross:!!v && v.squad!==id});
      };
      if(!g || (alive && !free(u)) || dot(f,seat.axis)<.7 || tick-seat.last>16 ||
          !terrain.isFree(seat.at,u.stats.radius) || (alive && routed.has(id))) {
        this.seats.delete(u.id);
        continue;
      }
      if(!index.nearby(seat.at.x,seat.at.y,size*4,u.team===0?1:0).some(e=>
        e.hp>0 && distance(e,seat.at)<=size*4 && terrain.canAttack(seat.at,e,false))) {
        this.seats.delete(u.id);
        continue;
      }
      if(lost && alive) seat.displaced??=tick;
      else seat.displaced=undefined;
      const open=!alive || seat.displaced!==undefined && tick-seat.displaced>=4;
      const injured=u.hp<u.stats.hp*.4 || lethal?.has(u.id);
      const close=u.hp<u.stats.hp*.2 || lethal?.has(u.id) || lost;
      const line=orders.get(u.id);
      const edge=line?.role==="outer" || !!line?.wing;
      const center=edge && (fronts.get(id)??[]).some(a=>dot(a,{x:-f.y,y:f.x})<dot(u,{x:-f.y,y:f.x})) &&
        (fronts.get(id)??[]).some(a=>dot(a,{x:-f.y,y:f.x})>dot(u,{x:-f.y,y:f.x}));
      if(alive && !lost && !ready.has(u.id) && line?.stage==="engage" && !line.reengaging &&
          (!edge || center || style(u)==="shield") && tick-seat.last<=frontLimits[style(u)][3]) {
        const goal=boundedFront(u,seat.at,line.point,f,medians.get(id)??dot(seat.at,f));
        if(distance(goal,line.point)>.001 && terrain.canMove(u,goal,u.stats.radius))
          orders.set(u.id,{...line,point:goal,reservation:undefined});
      }
      if(style(u)==="mounted" || (!lost && !injured && !center)) {
        seat.backup=seat.since=seat.remaining=undefined;
        continue;
      }
      if(open) {
        const occupant=live.find(v=>v!==u && v.hp>0 && distance(v,seat.at)<(u.stats.radius+v.stats.radius)*soft*.6);
        if(occupant) { report("arrived",occupant);this.seats.delete(u.id);continue; }
      }
      const role=style(u);
      if(role==="mounted") continue;
      const candidates=live.filter(v=>v!==u && available(v) && !used.has(v.id) &&
        (v.squad===id ? open || pool.has(v.id) || seat.backup===v.id || !fronts.has(id) :
          !pool.has(v.id) && safe.has(v.squad) && dot(axes.get(v.squad)!,f)>.5) &&
        distance(v,seat.at)<=2*v.stats.radius*(style(v)==="sword"?6:4) &&
        dot(v,f)<=dot(seat.at,f)+v.stats.radius);
      const rank=(v:Soldier)=>Number(v.squad!==id)*20+Number(v.id!==seat.backup)*6+
        order[role].indexOf(style(v))*2+Number(!pool.has(v.id));
      candidates.sort((a,b)=>rank(a)-rank(b)||distance(a,seat.at)-distance(b,seat.at)||a.id-b.id);
      let chosen:Soldier|undefined;
      for(const v of candidates) {
        const spacing=(u.stats.radius+v.stats.radius)*soft+.5;
        const goal=open ? seat.at : {x:seat.at.x-f.x*spacing,y:seat.at.y-f.y*spacing};
        const remaining=distance(v,goal);
        if(!terrain.isFree(goal,v.stats.radius) || !terrain.canMove(v,goal,v.stats.radius) ||
          slots.some(s=>distance(goal,s.point)<(v.stats.radius+s.radius)*soft) ||
          !bodyPathClear(v,goal,index,true,v,true,soft,terrain.opposingPathScale,terrain.friendlyRadius)) continue;

        if(seat.backup===v.id && remaining>v.stats.radius*.34 && seat.since!==undefined &&
            tick-seat.since>=8 && remaining>=(seat.remaining??Infinity)-.2) continue;
        if(v.id!==seat.backup || remaining<(seat.remaining??Infinity)-.2) {
          seat.since=tick;seat.remaining=remaining;
        }
        chosen=v;
        used.add(v.id);
        slots.push({point:goal,radius:v.stats.radius});
        seat.backup=v.id;
        if(open || close) {
          orders.set(v.id,{role:"fill",row:open?1:2,stage:"engage",lineSquad:id,
            point:copy(goal),reservation:copy(goal),pressure:true,guard:alive?u.id:undefined});
        } else {
          orders.set(v.id,{role:"reserve",row:2,stage:"engage",lineSquad:id,point:copy(v),guard:u.id});
        }
        report(open?"assigned":close?"approach":"watch",v);
        break;
      }
      if(!chosen) {
        seat.backup=seat.since=seat.remaining=undefined;
        report(open?"vacant":lost?"recover":"blocked");
        if(center && line && tick-seat.last<=frontLimits[role][3])
          orders.set(u.id,{...line,point:copy(u),reservation:undefined,role:"rank"});
      } else if(center && !injured && !lost && style(u)==="sword" && line) orders.set(u.id,line);
      if(lost && alive && !open && !ready.has(u.id) && !u.brace && terrain.canMove(u,seat.at,u.stats.radius))
        orders.set(u.id,{role:"rank",row:1,lineSquad:id,stage:"engage",point:copy(seat.at)});
    }
    // A blocked reserve without a valid assignment must re-enter normal recovery.
    for(const id of deadlines) if(!used.has(id) && !pool.has(id) && orders.get(id)?.reason) {
      this.idle.delete(id);
      expired.add(id);
    }
    return expired;
  }
}
