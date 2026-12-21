import type { BattleRecovery } from "./battle-recovery";
import type { Point, Soldier } from "../domain";
import type { SoldierStore } from "../soldier-store";
import type { BattleTerrain } from "../terrain";
import { reservationTicks, taskPriority } from "./ai-config";

type Task = keyof typeof taskPriority;
type Space = keyof typeof reservationTicks;
interface Claim {
  kind: Space;
  point: Point;
  target?: number;
  route?: number;
}
interface Candidate { task: Task; claim?: Claim }
interface Request extends Claim {
  owner: number;
  team: number;
  radius: number;
  task: Task;
  distance: number;
}
interface Lease extends Request { until: number; progress: number; best: number }
interface Decision {
  task: Task;
  rejected: { task: Task; reason: string }[];
  blocker?: number;
  reason?: string;
  moves: number;
}
const distance = (a: Point,b: Point) => Math.hypot(a.x-b.x,a.y-b.y);
const mounted = (kind: Space) => kind==="landing" || kind==="lane";
const same = (a: Request,b: Request) => a.kind===b.kind && a.task===b.task &&
  a.route===b.route && a.target===b.target && distance(a.point,b.point)<a.radius;

/** One per simulation. Proposals are collected before any front moves.
 * Only actual, exclusive destinations participate, never a shared march anchor. */
export class MovementArbiter {
  constructor(readonly recovery?:BattleRecovery){}
  private yields=new Map<number,{winner:number;until:number}>();
  private tick=0;
  private decisions=new Map<number,Decision>();
  private leases=new Map<number,Lease>();
  private pending: Request[]=[];
  private readonly wake=new Set<number>();

  begin(tick: number) {
    this.tick=tick;
    this.decisions.clear();
    this.pending.length=0;
  }

  propose(u: Soldier, radius: number, options: Candidate[]) {
    if (this.decisions.has(u.id)) throw new Error("Duplicate movement plan");
    const [first,...rest]=options.slice().sort((a,b)=>taskPriority[a.task]-taskPriority[b.task]);
    const d: Decision={task:first.task,moves:0,
      rejected:rest.map(o=>({task:o.task,reason:"priority"}))};
    this.decisions.set(u.id,d);
    const c=first.claim;
    if (c) this.pending.push({...c,point:{x:c.point.x,y:c.point.y},owner:u.id,
      team:u.team,radius,task:first.task,distance:distance(u,c.point)});
  }

  resolve(store: SoldierStore, terrain: BattleTerrain) {
    const next=new Map<number,Lease>();
    const previous=this.leases;
    const retained=(a: Request)=>{
      const old=previous.get(a.owner);
      return old && old.until>this.tick && same(a,old) ? old : undefined;
    };
    const yielding=new Set<number>();
    if(this.recovery){
      const active=new Map(this.pending.map(r=>[r.owner,r]));
      for(const [id,y] of this.yields){
        const a=active.get(id),b=active.get(y.winner);
        if(!a || !b || this.tick>=y.until || !retained(b) || a.task!==b.task ||
            distance(a.point,b.point)>=a.radius+b.radius)this.yields.delete(id);
        else yielding.add(id);
      }
    }
    this.pending.sort((a,b)=>taskPriority[a.task]-taskPriority[b.task] ||
      Number(yielding.has(a.owner))-Number(yielding.has(b.owner)) ||
      (this.recovery ? (retained(b)?.progress??0)-(retained(a)?.progress??0) : 0) ||
      Number(!!retained(b))-Number(!!retained(a)) || a.distance-b.distance || a.owner-b.owner);
    for(const request of this.pending) {
      const {owner,point,target,radius,kind}=request;
      const u=store.require(owner), old=previous.get(owner);
      const d=this.decisions.get(owner)!;
      if (u.hp<=0 || (target!==undefined && (store.get(target)?.hp??0)<=0) ||
          !terrain.isFree(point,u.stats.radius)) d.reason="invalid";
      else if(this.recovery?.reject(owner,point,this.tick) || this.recovery && this.recovery.stale(owner) && !!retained(request))d.reason="replan";
      else if(old && old.until<=this.tick && same(old,request)) d.reason="expired";
      else for(const other of next.values()) {
        if(other.team!==u.team || mounted(other.kind)!==mounted(kind)) continue;
        if(distance(point,other.point)<radius+other.radius) {
          d.blocker=other.owner;
          if(this.recovery && !yielding.has(owner))this.yields.set(owner,{winner:other.owner,until:this.tick+6});
          d.reason="occupied";
          break;
        }
      }
      if(d.reason) {
        d.rejected.push({task:d.task,reason:d.reason});
        d.task="reserve";
        this.wake.add(owner);
        continue;
      }
      const prior=retained(request);
      next.set(owner,{...request,until:prior?.until??this.tick+reservationTicks[kind],
        best:prior?.best??request.distance,progress:prior?.progress??0});
    }
    this.leases=next;
  }

  task(id:number) { return this.decisions.get(id)?.task; }
  /** A late legal defense, control or change of orders invalidates the old slot. */
  replace(id:number, task:Task) {
    const d=this.decisions.get(id)!;
    if(d.moves) throw new Error("Cannot replace a committed displacement");
    if(d.task!==task) d.rejected.push({task:d.task,reason:"superseded"});
    d.task=task;
    d.reason=undefined;
    d.blocker=undefined;
    this.leases.delete(id);
    this.wake.delete(id);
  }
  commit(id:number) {
    const d=this.decisions.get(id)!;
    if(d.moves || d.reason || d.task==="safety" || d.task==="windup" || d.task==="defense") return false;
    d.moves=1;
    return true;
  }

  // Bound progress by the requested step AND the post-collision displacement.
  settle(store: SoldierStore) {
    for(const [id,lease] of this.leases) {
      const u=store.require(id);
      if(!this.decisions.get(id)?.moves || !u.moving || !u.intendedTravel) continue;
      const from={x:u.prevX,y:u.prevY};
      const aimed={x:from.x+u.intendedTravel.x,y:from.y+u.intendedTravel.y};
      const gain=distance(from,lease.point)-Math.max(distance(aimed,lease.point),distance(u,lease.point));
      // Backtracking, ally pushes and a moving goal cannot pay for the same ground twice.
      const remaining=distance(u,lease.point);
      lease.progress+=Math.max(0,Math.min(gain,lease.best-remaining));
      lease.best=Math.min(lease.best,remaining);
      if(lease.progress>=lease.radius*.25) {
        lease.until=this.tick+reservationTicks[lease.kind];
        lease.progress=0;
      }
    }
  }
  afterCombat(store: SoldierStore, controlled: (u:Soldier)=>boolean) {
    for(const [id,lease] of this.leases) {
      const u=store.require(id);
      if(u.hp>0 && !controlled(u) && u.attackAt<0 &&
          (lease.target===undefined || (store.get(lease.target)?.hp??0)>0)) continue;
      this.leases.delete(id);
      if(u.hp>0) this.wake.add(id);
    }
    for(const id of this.wake) {
      const u=store.require(id);
      if(u.hp>0) u.thinkAt=0;
    }
    this.wake.clear();
  }
  inspect() {
    return Object.freeze([...this.decisions].map(([id,d])=>{
      const slot=this.leases.get(id);
      return Object.freeze({tick:this.tick,id,...d,priority:taskPriority[d.task],
        rejected:Object.freeze(d.rejected.map(r=>Object.freeze({...r}))),
        slot:slot && Object.freeze({...slot,point:Object.freeze({...slot.point})})});
    }));
  }
}
