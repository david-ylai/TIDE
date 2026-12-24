import type { BattleRules } from "../rules";
import { breachAxis } from "./breakthrough-plan";
import type { MovementMark } from "../observation";
import { coneLine, crossing, entryValue, liveTail, MountedLanes } from "./mounted-lanes";
import { trackFront, type FrontTrack } from "./moving-intercept";
import { aiTiming, openingRules, type CavalryTrialRules } from "./ai-config";
import type { Point, Soldier } from "../domain";
import type { RegimentCommand } from "../regiment-formation";
import type { SquadPosition } from "../squad-tactics";
import type { BattleTerrain } from "../terrain";
import { segmentDistance } from "../contact-space";
import { crowdedChargeFront,lineFor,lineOffsets,type MountedLine } from "./mounted-line";

type Approach = { blocked?:number; risk?:number; turning?:Point; track?: FrontTrack; liveGap?: number; misses?: number; enemy: number; side: -1 | 1; path: Point[]; offsets: Map<number, Point>;
  bestGap: number; lastProgress: number; revision: number; closing?: boolean; concentrated?: boolean };
type Wedge = { axis: Point; frame: Map<number,Point>; blend: number };
const gap = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const average = (units: readonly Soldier[]): Point => units.reduce((p, u) =>
  ({ x: p.x + u.x / units.length, y: p.y + u.y / units.length }), { x: 0, y: 0 });

// One attempt after four blocked ticks, another at the handoff deadline.
// A new crossing hazard still wakes the planner between those deadlines.
export function recheckCorridor(blocked:number,risk:number,dt:number,coordinated:boolean){
  const due=(seconds:number,threshold:number)=>seconds>=threshold-1e-8 && seconds-dt<threshold-1e-8;
  return coordinated ? due(blocked,.2) || blocked>=.35-1e-8 || due(risk,.2)
    : blocked>=.2-1e-8 || Math.abs(risk-.2)<1e-8;
}

class SearchFrame {
  readonly centers:Map<SquadPosition,Point>;
  readonly sorted:Soldier[];
  constructor(groups:readonly SquadPosition[]){
    this.centers=new Map(groups.map(g=>[g,average(g.living)]));
    this.sorted=groups.flatMap(g=>g.living).sort((a,b)=>a.x-b.x);
  }
  start(x:number){
    let lo=0,hi=this.sorted.length;
    while(lo<hi){
      const mid=(lo+hi)>>>1;
      if(this.sorted[mid].x<x-1e-6)lo=mid+1;
      else hi=mid;
    }
    return lo;
  }
}

function corridor(origin: Point, offsets: ReadonlyMap<number, Point>, group: readonly Soldier[], path: readonly Point[],
  blockers: readonly Soldier[], terrain: BattleTerrain, predict=false): boolean {
  let elapsed=0;
  let from = origin;
  for (const to of path) {
    const duration=gap(from,to)/group[0].stats.speed;
    for (const rider of group) {
      const o = offsets.get(rider.id)!;
      const a = { x: from.x + o.x, y: from.y + o.y }, b = { x: to.x + o.x, y: to.y + o.y };
      if (!terrain.canMove(a, b, rider.stats.radius)) return false;
      const left=Math.min(a.x,b.x), right=Math.max(a.x,b.x);
      const top=Math.min(a.y,b.y), bottom=Math.max(a.y,b.y);
      for (const body of blockers) {
        const radius = rider.team === body.team
          ? (terrain.friendlyRadius(rider) + terrain.friendlyRadius(body)) * (terrain.localBodyClearance?.friendly ?? .92)
          : (rider.stats.radius + body.stats.radius) * terrain.opposingPathScale;
        // Include the full prediction horizon plus crossing's speed margin.
        const moving=predict && rider.team===body.team && body.moving && elapsed<1.5;
        const pad=radius+(moving?1.6*body.stats.speed:0)+1e-6;
        if(body.x<left-pad || body.x>right+pad || body.y<top-pad || body.y>bottom+pad)continue;
        if (moving && crossing(a,b,body,elapsed,duration,radius))return false;
        if (segmentDistance(a, b, body) + .02 < Math.min(radius, gap(a, body))) return false;
      }
    }
    elapsed+=duration;
    from = to;
  }
  return true;
}

/** One bounded route per regiment. This layer owns no soldier movement or impact. */
export class CavalryApproach {
  private readonly routes = new Map<string, Approach>();
  private readonly finished = new Set<string>();
  private readonly wedges = new Map<string,Wedge>();
  private readonly lines = new Map<string,MountedLine>();
  private readonly lineOrigins = new Map<string,ReadonlyMap<number,Point>>();
  private readonly tails = new Map<string,number>();
  private readonly lanes?:MountedLanes;
  private nextPlan = 0;
  constructor(private readonly rules: CavalryTrialRules, private readonly intercept = false,
    private readonly integrated = false, private readonly movingIntercept = false, lanes=false, private readonly runup=58, private readonly recovery=false, private readonly coordinated=false, private readonly breakthrough=false,
    private readonly defenses?:BattleRules) {
    if(lanes)this.lanes=new MountedLanes();
  }

  update(positions: readonly SquadPosition[], commands: ReadonlyMap<string, RegimentCommand>, terrain: BattleTerrain, time: number, dt: number, mark?:MovementMark) {
    if (terrain.highland) return;
    this.lanes?.prune(new Set(positions.map(p=>p.squad.regimentId??"")),new Set(positions.map(p=>p.squad.id)),time);
    // No soldiers move during this update. Share only immutable geometry
    // across formations. Live claims and route costs remain per formation.
    const coordinate=this.defenses?.soldierAI?.coordinatedPursuit;
    const reserved=new Set<number>();
    if(coordinate)for(const c of commands.values())if(c.chaseOwner!==undefined)reserved.add(c.chaseOwner);
    let frame:SearchFrame|undefined;
    const refresh = time >= this.nextPlan;
    if (refresh) this.nextPlan = time + aiTiming.cavalryRefresh;
    for (const group of positions) {
      const { squad, living } = group, id = squad.regimentId;
      if (!id || squad.holdArea || squad.kind !== "cavalry" || this.finished.has(id)) continue;
      const cmd = commands.get(id);
      if (!cmd) continue;
      if(coordinate && cmd.standby){
        this.routes.delete(id);
        this.lanes?.release(id);
        this.wedges.delete(id);
        continue;
      }
      const passage = terrain.passages?.squads.has(squad.id);
      if (passage && !this.rules.handoff) { this.routes.delete(id); continue; }
      const center = average(living);
      const enemy = positions.filter(p => p.squad.team !== squad.team);
      const handoff = (blocked: boolean) => {
        const lastRoute = this.routes.get(id);
        this.lanes?.release(id);
        this.finished.add(id);
        this.routes.delete(id);
        this.wedges.delete(id);
        this.lines.delete(id);
        this.lineOrigins.delete(id);
        this.tails.delete(id);
        if (!this.rules.handoff) return;
        const nearest = enemy.slice().sort((a,b)=>gap(center,a)-gap(center,b))[0];
        const front = enemy.find(p => p.squad.id === lastRoute?.enemy) ?? nearest;
        const distance = front ? gap(front,center) : 0;
        const forward = front && distance > 1 ?
          { x: (front.x-center.x)/distance, y: (front.y-center.y)/distance } :
          { x: Math.sin(cmd.heading), y: -Math.cos(cmd.heading) };
        const depths = living.map(u => u.x*forward.x + u.y*forward.y);
        const depth = Math.max(...depths)-Math.min(...depths)+living[0].stats.range;
        const tailSeconds = Math.min(this.rules.stallSeconds, depth / Math.max(1,living[0].stats.speed));
        cmd.mountedContact = { forward, ...(this.lanes && !blocked ? {dynamic:true as const}:{}), until: time + (blocked ? 0 : tailSeconds), rejoin: this.rules.handoff === "rejoin",
          individualMelee: this.rules.individualMelee };
        cmd.flankManeuver = undefined;
        cmd.targetSquad = nearest?.squad.id;
      };
      if (passage) { handoff(true); continue; }
      if (living.some(u => u.chargeSpent) || enemy.some(p => p.living.some(v =>
        living.some(u => {
          const reach=u.stats.radius+v.stats.radius+4;
          return Math.abs(u.x-v.x)<reach && Math.abs(u.y-v.y)<reach &&
            gap(u,v)<reach && terrain.canAttack(u,v,false);
        })))) {
        const line=this.lines.get(id);
        const wedge=this.routes.get(id)?.concentrated ? this.wedges.get(id) : undefined;
        if(!line && !wedge){handoff(false);continue;}
        if(this.lanes){
          const axis=line?.forward??wedge?.axis;
          const foes=enemy.flatMap(p=>p.living);
          const activeTail=new Set(living.filter(u=>axis && liveTail(u,axis,foes,terrain,dt)).map(u=>u.id));
          if(!axis || !activeTail.size){handoff(true);continue;}
          this.tails.set(id,time);
          cmd.mountedContact={forward:axis,until:time+dt,activeTail,rejoin:true,retainMarch:true,
            individualMelee:this.rules.individualMelee};
        } else {
          let until=this.tails.get(id);
          if(until===undefined) {
            until=time+this.rules.stallSeconds;
            this.tails.set(id,until);
          }
          cmd.mountedContact={forward:line?.forward ?? wedge!.axis,until,rejoin:true,retainMarch:true,
            individualMelee:this.rules.individualMelee};
          if(time>=until || living.every(u=>u.chargeSpent)) { handoff(true); continue; }
        }
      }
      const priority=cmd.chaseOwner??cmd.reliefTarget??cmd.armyTarget;
      const objectives=coordinate && enemy.some(p=>p.living.length<=3) && enemy.length>1
        ? enemy.filter(p=>cmd.chaseOwner!==undefined ? p.squad.id===cmd.chaseOwner :
            p.living.length>3 || !reserved.has(p.squad.id) && p.squad.id===priority) : enemy;
      const bodies = positions.filter(p => p !== group).flatMap(p => p.living);
      let evaluated=false,answer:Approach|undefined;
      const search=(targets:readonly SquadPosition[])=>{
        const all=targets===enemy;
        if(this.coordinated && all && evaluated)return answer;
        if(this.coordinated)frame??=new SearchFrame(positions);
        const allowed=objectives===enemy?targets:targets.filter(p=>objectives.includes(p));
        const result=this.find(group,center,allowed,bodies,terrain,time,
          cmd.chaseOwner??cmd.reliefTarget??cmd.armyTarget,mark,frame);
        if(all){evaluated=true;answer=result;}
        return result;
      };
      let plan = this.routes.get(id);
      let invalidated = false;
      let incoming:Point|undefined;
      // Retarget only a distant, uncommitted approach. The impact line
      // and any running tail keep their geometry until contact is settled.
      if(plan && objectives!==enemy && objectives.length && !objectives.some(e=>e.squad.id===plan!.enemy) &&
          !this.lines.has(id) && !this.tails.has(id) && !living.some(u=>u.chargeArmed || u.attackAt>=0 || u.followThrough)){
        const replacement=search(enemy);
        if(replacement){
          this.lanes?.release(id);
          this.wedges.delete(id);
          this.routes.set(id,replacement);
          plan=replacement;
        }
      }
      if (plan && (!enemy.some(e => e.squad.id === plan!.enemy) || plan.revision !== terrain.navigation.revision)) {
        if(this.tails.has(id)) { handoff(true); continue; }
        if(this.lanes)incoming=this.lines.get(id)?.forward??this.wedges.get(id)?.axis;
        this.lanes?.release(id);
        this.routes.delete(id); plan = undefined;
        if (this.movingIntercept) {
          this.wedges.delete(id);
          invalidated = true;
        }
        this.lines.delete(id);
        this.lineOrigins.delete(id);
      }
      if(this.lanes && plan && !this.tails.has(id) && !living.some(u=>u.attackAt>=0 || u.followThrough)){
        const d=gap(center,plan.path[0])||1;
        const axis={x:(plan.path[0].x-center.x)/d,y:(plan.path[0].y-center.y)/d};
        const stopped=living.filter(u=>!u.moving).length>living.length/2;
        const friends=bodies.filter(v=>v.team===squad.team);
        const risk=!this.lines.has(id) && living.some(u=>friends.some(v=>crossing(u,
          {x:u.x+axis.x*u.stats.speed*1.5,y:u.y+axis.y*u.stats.speed*1.5},v,0,1.5,
          terrain.friendlyRadius(u)+terrain.friendlyRadius(v))));
        plan.risk=risk ? (plan.risk??0)+dt : 0;
        plan.blocked=stopped ? (plan.blocked??0)+dt : 0;
        if(recheckCorridor(plan.blocked,plan.risk,dt,this.coordinated)){
          const revised=search(enemy);
          const alternate=revised && (revised.enemy!==plan.enemy || gap(revised.path[0],plan.path[0])>living[0].stats.radius*2);
          if(alternate && (stopped || revised.enemy===plan.enemy && revised.path.length<plan.path.length)){
            revised.blocked=plan.blocked;
            this.lines.delete(id);this.lineOrigins.delete(id);this.wedges.delete(id);
            this.lanes.release(id);
            this.routes.set(id,revised);plan=revised;
          } else if(plan.blocked>=.35-1e-8){
            handoff(true);continue;
          }
        }
      }
      // Recheck a moving front, not just progress toward a stale waypoint.
      // Never redirect riders already committed to a collision.
      if (this.intercept && plan && refresh && !this.tails.has(id) &&
          !living.some(u => u.attackAt >= 0) && !plan.closing) {
        const target = enemy.find(p => p.squad.id === plan!.enemy)!;
        const liveGap=gap(center,target);
        plan.misses=plan.liveGap===undefined || liveGap < plan.liveGap-1 ? 0 : (plan.misses??0)+1;
        plan.liveGap=liveGap;
        const remaining = plan.path.reduce((sum,p,i) => sum + gap(i ? plan!.path[i-1] : center,p),0);
        const lead = living[0].stats.radius * 2;
        const stale = plan.misses >= aiTiming.staleChecks;
        // A shorter path through the front can cancel a working flank.
        const revised = stale || (!this.integrated && plan.path.length>1)
          ? search(enemy) : undefined;
        if (revised) {
          const cost = revised.path.reduce((sum,p,i) => sum + gap(i ? revised.path[i-1] : center,p),0);
          const nearer = revised.enemy !== plan.enemy && cost + lead < remaining &&
            (stale || target.squad.kind!=="archer");
          const cut = revised.enemy === plan.enemy && revised.path.length < plan.path.length && cost + lead < remaining;
          const drift = stale && revised.enemy===plan.enemy &&
            gap(plan.path[plan.path.length-1],revised.path[revised.path.length-1])>lead;
          if (nearer || cut || drift) {
            this.lines.delete(id);
            this.lineOrigins.delete(id);
            this.wedges.delete(id);
            this.routes.set(id, revised);
            plan = revised;
          }
        }
        if (plan.path.length === 1 && plan.enemy === target.squad.id && this.lines.has(id) &&
            gap(center, plan.path[0]) > gap(center, target) + lead) {
          this.lines.delete(id);
          this.lineOrigins.delete(id);
          plan.path[0] = average(target.living);
        }
      }
      // Track the live front independently of the expensive corridor refresh.
      // A committed attack or the tail of a charge owns its original heading.
      if (plan?.track && !this.tails.has(id) && !living.some(u=>u.attackAt>=0 || u.followThrough)) {
        const front=enemy.find(e=>e.squad.id===plan!.enemy)!;
        const line=this.lines.get(id);
        const aim=trackFront(plan.track, center, average(front.living), front.living.length,
          living, plan.path, line, terrain, dt, front, enemy);
        if (aim) {
          plan.path[0]=aim.point;
          if (line) this.lines.set(id,{...line, forward:aim.axis});
          if (!plan.closing) {
            plan.closing=true;
            plan.bestGap=gap(center,aim.point);
            plan.lastProgress=time;
          }
        }
      }
      if (plan) {
        const d = gap(center, plan.path[0]), radius = living[0].stats.radius;
        if (d < plan.bestGap - 3) { plan.bestGap = d; plan.lastProgress = time; }
        if (d <= radius * 2 && plan.path.length > 1) {
          plan.path.shift(); plan.bestGap = gap(center, plan.path[0]); plan.lastProgress = time;
        } else if (d <= radius * 2 && !plan.closing) {
          plan.closing = true;
          plan.path[0] = average(enemy.find(e => e.squad.id === plan!.enemy)!.living);
          plan.bestGap = gap(center, plan.path[0]); plan.lastProgress = time;
        } else if ((!this.lanes || !this.tails.has(id)) && time - plan.lastProgress > this.rules.stallSeconds) {
          // The normal frontage can take over without a retreat or another run-up.
          handoff(true); continue;
        }
      }
      if (!plan && (refresh || invalidated)) {
        const heading=incoming;
        const ahead=heading ? enemy.filter(e=>(e.x-center.x)*heading.x+(e.y-center.y)*heading.y>0) : enemy;
        plan = search(ahead);
        if(!plan && heading){handoff(true);continue;}
        if(plan && heading && living.some(u=>u.chargeArmed))plan.turning=heading;
        if (plan) this.routes.set(id, plan);
      }
      if (!plan) continue;
      const target = enemy.find(e => e.squad.id === plan!.enemy)!;
      if (this.intercept && plan.closing && !plan.track?.active && refresh && !this.tails.has(id) &&
          terrain.canMove(center,target,living[0].stats.radius)) plan.path[0]=average(target.living);
      let point = plan.path[0];
      // Replacement targets may enter at a very different bearing. Keep the
      // original waypoint and bend the command, without banking a new run-up.
      if(plan.turning && !this.tails.has(id)){
        const course=Math.atan2(plan.turning.y,plan.turning.x);
        const delta=Math.atan2(point.y-center.y,point.x-center.x)-course;
        const turn=Math.atan2(Math.sin(delta),Math.cos(delta));
        const limit=aiTiming.steerRadiansPerSecond*dt;
        if(Math.abs(turn)<=limit)plan.turning=undefined;
        else {
          const h=course+Math.sign(turn)*limit;
          plan.turning={x:Math.cos(h),y:Math.sin(h)};
          const step=living[0].stats.radius*3;
          point={x:center.x+step*plan.turning.x,y:center.y+step*plan.turning.y};
          if(!terrain.canMove(center,point,living[0].stats.radius)){handoff(true);continue;}
        }
      }
      const distance = gap(center, target) || 1;
      cmd.targetSquad = target.squad.id;
      cmd.waiting = false;
      cmd.destination = point;
      cmd.heading = Math.atan2(point.x - center.x, center.y - point.y);
      const wedgeAxis=plan.concentrated&&this.tails.has(id)?cmd.mountedContact!.forward:undefined;
      const wedgeGoal=wedgeAxis ? {x:center.x+wedgeAxis.x*living[0].stats.radius*8,
        y:center.y+wedgeAxis.y*living[0].stats.radius*8} : point;
      let offsets=this.lineOrigins.get(id) ??
        (this.rules.wedge ? this.shape(id,living,center,wedgeGoal,terrain,dt) ?? plan.offsets : plan.offsets);
      let line=this.lines.get(id);
      const radius=living[0].stats.radius;
      if(!plan.turning && this.rules.impactLine && !line && !plan.concentrated && plan.path.length===1) {
        const d=gap(center,point)||1;
        const forward={x:(point.x-center.x)/d,y:(point.y-center.y)/d};
        const available=enemy.flatMap(p=>p.living).filter(u=>gap(u,target)<radius*30);
        const edge=Math.min(...available.map(u=>(u.x-center.x)*forward.x+(u.y-center.y)*forward.y));
        const advanceSeconds=target.squad.kind==="archer"?2.2:2;
        if(edge>radius*3 && edge<living[0].stats.speed*advanceSeconds+radius*3) {
          plan.concentrated = !this.lanes && this.rules.conditionalLine && crowdedChargeFront(living,center,forward,enemy,edge,terrain);
          if(this.lanes){
            const entry=this.breakthrough && !this.tails.has(id) && !living.some(u=>u.attackAt>=0 || u.followThrough)
              ? breachAxis(living,center,forward,target,bodies,terrain,time,this.runup,
                landing=>this.lanes!.cost(id,living[0],center,landing,landing,time,radius*3),this.defenses,
                coordinate && cmd.chaseOwner===undefined ? reserved : undefined)
              : forward;
            line=coneLine(living,center,entry,terrain,bodies,time,target.squad.kind==="archer");
          }
          else if (!plan.concentrated) line=lineFor(living,center,forward,available,terrain,time);
          if(line) {
            this.lines.set(id,line);
            this.lineOrigins.set(id,offsets);
          }
        }
      }
      // Check the outer riders even during follow-through. Never point a
      // retained formation beyond a lateral boundary after passing its target.
      const axis=line?.forward ?? wedgeAxis;
      if (this.integrated && axis && axis.x !== 0) {
        const outer=axis.x>0 ? Math.max(...living.map(u=>u.x)) : Math.min(...living.map(u=>u.x));
        const next=outer+axis.x*radius*2;
        if ((next<radius || next>terrain.world.width-radius) &&
            target.living.every(u=>(u.x-outer)*axis.x<=0)) {
          handoff(true);
          continue;
        }
      }
      if (wedgeAxis) {
        cmd.destination = wedgeGoal;
        cmd.heading = Math.atan2(wedgeAxis.x,-wedgeAxis.y);
      }
      if (this.intercept && line && !this.tails.has(id)) {
        // End a stale straight run at the live battle line, not the map edge.
        const along=(p:Point)=>(p.x-center.x)*line!.forward.x+(p.y-center.y)*line!.forward.y;
        const nose=Math.max(...living.map(along));
        if (Math.max(...target.living.map(along)) < nose-radius ||
            !terrain.canMove(center,{x:center.x+line.forward.x*radius*2,y:center.y+line.forward.y*radius*2},radius)) {
          handoff(false);
          continue;
        }
      }
      if(line) {
        offsets=lineOffsets(line,offsets,time,living[0].stats.speed,radius);
        cmd.destination={x:center.x+line.forward.x*radius*8,y:center.y+line.forward.y*radius*8};
        cmd.heading=Math.atan2(line.forward.x,-line.forward.y);
      }
      if(this.lanes){
        const extent=Math.max(...living.map(u=>Math.abs(u.x-center.x)+u.stats.radius));
        const landing=coordinate && line ? {x:center.x+line.forward.x*distance,y:center.y+line.forward.y*distance}
          : plan.path[plan.path.length-1];
        this.lanes.reserve(id,living[0],center,point,landing,plan.enemy,time,extent);
        if((plan.blocked??0)>=.1-1e-8){
          const next=new Map(offsets);
          for(const u of living){
            const v=bodies.find(v=>v.team===u.team && gap(v,u)<radius*4);
            if(!v)continue;
            const o=offsets.get(u.id)!;
            const sign=Math.sign((u.x-v.x)*Math.cos(cmd.heading)+(u.y-v.y)*Math.sin(cmd.heading))||plan.side;
            next.set(u.id,{x:o.x+sign*radius*Math.cos(cmd.heading),y:o.y+sign*radius*Math.sin(cmd.heading)});
          }
          offsets=next;
        }
      }
      cmd.flankManeuver = { side: plan.side, phase: "march", center, offsets,
        ...(this.rules.wedge?{slotLead:living[0].stats.radius*2}:{}),
        ...(this.rules.impactLine?{mountedApproach:true}:{}),
        ...(line?{impactLine:true}:{}),
        ...(plan.turning?{braking:true}:{}),
        forward: { x: (target.x - center.x) / distance, y: (target.y - center.y) / distance } };
    }
  }

  private shape(id: string, living: readonly Soldier[], center: Point, goal: Point, terrain: BattleTerrain, dt: number) {
    const d=gap(center,goal);
    if(d<1) return undefined;
    const axis={x:(goal.x-center.x)/d,y:(goal.y-center.y)/d};
    const side={x:axis.y,y:-axis.x};
    let shape=this.wedges.get(id);
    if(!shape || axis.x*shape.axis.x+axis.y*shape.axis.y<.85) {
      shape={axis,blend:0,frame:new Map(living.map(u=>{
        const x=u.x-center.x,y=u.y-center.y;
        return [u.id,{x:x*side.x+y*side.y,y:x*axis.x+y*axis.y}];
      }))};
      this.wedges.set(id,shape);
    }
    const radius=Math.max(...living.map(u=>u.stats.radius));
    const projection=(u: Soldier)=>shape.frame.get(u.id)!;
    const wing=Math.max(...living.map(u=>Math.abs(projection(u).x)));
    const nose=Math.max(...living.map(u=>projection(u).y));
    const apex=living.find(u=>u.leader)??living.reduce((a,b)=>projection(a).y>=projection(b).y?a:b);
    const step=Math.min(d,radius*6);
    const open=terrain.sample(center.x,center.y).charge &&
      terrain.canMove(center,{x:center.x+axis.x*step,y:center.y+axis.y*step},wing+radius);
    shape.blend=Math.max(0,Math.min(1,shape.blend+dt*(open?2:-2)));
    const taper=(u: Soldier)=>u===apex ? {x:0,y:nose+radius} : {
      x:projection(u).x,y:Math.min(projection(u).y,nose-radius*(this.rules.impactLine?1.5:2)-
        Math.abs(projection(u).x)*(this.rules.impactLine ? .62 : .75)),
    };
    const lift=living.reduce((sum,u)=>sum+projection(u).y-taper(u).y,0)/living.length;
    return new Map(living.map(u=>{
      const a=projection(u),b=taper(u);
      const x=a.x+(b.x-a.x)*shape.blend,y=a.y+(b.y+lift-a.y)*shape.blend;
      return [u.id,{x:x*side.x+y*axis.x,y:x*side.y+y*axis.y}];
    }));
  }

  private find(group: SquadPosition, origin: Point, enemy: readonly SquadPosition[], bodies: readonly Soldier[],
    terrain: BattleTerrain, time: number, allocation?:number,mark?:MovementMark,frame?:SearchFrame): Approach | undefined {
    mark?.("mountedSearch");
    const offsets = new Map(group.living.map(u => [u.id, { x: u.x - origin.x, y: u.y - origin.y }]));
    const extent = Math.max(...group.living.map(u => Math.abs(u.x - origin.x) + u.stats.radius));
    // The first possible obstruction is often next to the launch point.
    // Test those bodies first. Both passes use the same exact swept test.
    const local:Soldier[]=[], distant:Soldier[]=[];
    const launch=extent+this.rules.laneMargin+40;
    for(const body of bodies){
      const list=Math.abs(body.x-origin.x)<=launch && Math.abs(body.y-origin.y)<=launch?local:distant;
      list.push(body);
    }
    const blockers=local.concat(distant);
    // Stable x ordering preserves equal-coordinate opening choices.
    const sortedBodies=this.lanes?(frame?.sorted??bodies.slice().sort((a,b)=>a.x-b.x)):bodies;
    const claims=new Map<number,number>();
    if(this.lanes)for(const u of bodies)if(u.team===group.squad.team && u.target>=0)
      claims.set(u.target,(claims.get(u.target)??0)+1);
    const archers = this.lanes?[]:enemy.filter(p => p.squad.kind === "archer").sort((a,b)=>gap(a,origin)-gap(b,origin)).slice(0,3);
    let best: Approach | undefined, score = Infinity;
    const closest=!this.lanes && this.rules.wedge ? enemy.slice().sort((a,b)=>gap(a,origin)-gap(b,origin))[0] : undefined;
    for (const candidate of this.lanes ? enemy : [...new Set(closest?[...archers,closest]:archers)]) {
      if (!this.lanes && best && candidate.squad.kind!=="archer") continue;
      const goal = frame?.centers.get(candidate)??average(candidate.living);
      const direction = group.squad.team === 0 ? -1 : 1;
      const initial = gap(origin, goal);
      if (initial <= 1) continue;
      const r=group.living[0].stats.radius;
      const route=this.lanes && !terrain.canMove(origin,goal,r) ?
        terrain.navigation.route("mounted:"+group.squad.id,origin,goal,r,undefined,candidate.squad.id,true):[];
      const baseline=route.length ? route.reduce((n,p,i)=>n+gap(i?route[i-1]:origin,p),0):initial;
      const approach = (from: Point) => {
        const distance=gap(from,goal)||1;
        const dx=(goal.x-from.x)/distance,dy=(goal.y-from.y)/distance;
        let nose=-Infinity;
        for(const u of group.living)nose=Math.max(nose,(u.x-origin.x)*dx+(u.y-origin.y)*dy+u.stats.radius);
        return { x: goal.x - dx * (nose + 25), y: goal.y - dy * (nose + 25) };
      };
      let left=-goal.x,right=goal.x,previous:Soldier|undefined;
      const openings:Point[]=[];
      const minimum=Math.max(2*extent,2*r*openingRules.gallop[0]);
      for(let i=frame?frame.start(goal.x-300):0;i<sortedBodies.length;i++){
        const u=sortedBodies[i];
        if(frame && u.x>goal.x+300+1e-6)break;
        if(frame && u.squad===group.squad.id)continue;
        if(Math.abs(u.x-goal.x)>=300 || (u.y-origin.y)*direction<=-40 || (goal.y-u.y)*direction<=-50)continue;
        left=Math.max(left,-u.x+u.stats.radius);
        right=Math.max(right,u.x+u.stats.radius);
        if(this.lanes && previous && u.x-previous.x-previous.stats.radius-u.stats.radius>=minimum)
          openings.push({x:(previous.x+u.x)/2,y:(previous.y+u.y)/2});
        previous=u;
      }
      for (const side of [-1, 1] as const) {
        const outside = side * ((side===-1?left:right) + extent + this.rules.laneMargin);
        const shoulder = { x: outside, y: goal.y - direction * 15 };
        const lip = { x: outside, y: origin.y + direction * Math.min(45, initial * .22) };
        const end=approach(shoulder);
        const paths=[[shoulder,end],[lip,shoulder,end]];
        if(side===-1){
          paths.unshift([approach(origin)]);
          if(route.length>2)paths.push([...route.slice(1,-1),approach(route[route.length-2])]);
          for(const mid of openings)paths.push([mid,approach(mid)]);
        }
        for (const path of paths) {
          if(this.lanes && path.length>1 && best?.enemy===candidate.squad.id && best.path.length===1)continue;
          let length = 0, last = origin;
          for (const point of path) { length += gap(last, point); last = point; }
          let cost=length;
          if(this.lanes){
            const from=path.length===1?origin:path[path.length-2];
            const ratio=(length+gap(last,goal))/baseline;
            // Maximum entry value 100, pair and run-up bonuses 3 and 4.
            if(ratio>1.7 || length*.08-100-3-4>=score)continue;
            let v=candidate.living[0],nearest=gap(v,from);
            for(let i=1;i<candidate.living.length;i++){
              const next=candidate.living[i],d=gap(next,from);
              if(d<nearest){nearest=d;v=next;}
            }
            const value=entryValue(v,from,time);
            if(ratio>(value>=80?1.7:1.5))continue;
            const focus=claims.get(v.id)??0;
            const run=gap(from,goal)+group.living[0].chargeDistance;
            const pair=candidate.living.some(u=>u!==v && gap(u,v)<r*4);
            cost=length*.08-value+Math.max(0,ratio-1.25)*25+focus*3-(pair?3:0)-(run>=this.runup?4:0)+
              this.lanes.cost(group.squad.regimentId!,group.living[0],origin,path[0],last,time,extent);
            if(allocation!==undefined && allocation!==candidate.squad.id)
              cost+=candidate.living.length<=2?100:this.recovery?0:8;
          } else if(length>initial*this.rules.detourRatio)continue;
          if(cost>=score || !corridor(origin,offsets,group.living,path,blockers,terrain,!!this.lanes))continue;
          score=cost;
          best = { ...(this.movingIntercept ? {track:{last:goal,origin:goal,count:candidate.living.length}} : {}),
            enemy: candidate.squad.id, side, path, offsets, bestGap: gap(origin, path[0]),
            lastProgress: time, revision: terrain.navigation.revision };
        }
      }
    }
    mark?.("mounted");
    return best;
  }
}
