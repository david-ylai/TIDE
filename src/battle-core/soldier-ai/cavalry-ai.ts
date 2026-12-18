import { trackFront, type FrontTrack } from "./moving-intercept";
import { aiTiming, type CavalryTrialRules } from "./ai-config";
import type { Point, Soldier } from "../domain";
import type { RegimentCommand } from "../regiment-formation";
import type { SquadPosition } from "../squad-tactics";
import type { BattleTerrain } from "../terrain";
import { segmentDistance } from "../contact-space";
import { crowdedChargeFront,lineFor,lineOffsets,type MountedLine } from "./mounted-line";

type Approach = { track?: FrontTrack; liveGap?: number; misses?: number; enemy: number; side: -1 | 1; path: Point[]; offsets: Map<number, Point>;
  bestGap: number; lastProgress: number; revision: number; closing?: boolean; concentrated?: boolean };
type Wedge = { axis: Point; frame: Map<number,Point>; blend: number };
const gap = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const average = (units: readonly Soldier[]): Point => units.reduce((p, u) =>
  ({ x: p.x + u.x / units.length, y: p.y + u.y / units.length }), { x: 0, y: 0 });

function corridor(origin: Point, offsets: ReadonlyMap<number, Point>, group: readonly Soldier[], path: readonly Point[],
  blockers: readonly Soldier[], terrain: BattleTerrain): boolean {
  let from = origin;
  for (const to of path) {
    for (const rider of group) {
      const o = offsets.get(rider.id)!;
      const a = { x: from.x + o.x, y: from.y + o.y }, b = { x: to.x + o.x, y: to.y + o.y };
      if (!terrain.canMove(a, b, rider.stats.radius)) return false;
      for (const body of blockers) {
        const radius = rider.team === body.team
          ? (terrain.friendlyRadius(rider) + terrain.friendlyRadius(body)) * (terrain.localBodyClearance?.friendly ?? .92)
          : (rider.stats.radius + body.stats.radius) * terrain.opposingPathScale;
        if (segmentDistance(a, b, body) + .02 < Math.min(radius, gap(a, body))) return false;
      }
    }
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
  private nextPlan = 0;
  constructor(private readonly rules: CavalryTrialRules, private readonly intercept = false,
    private readonly integrated = false, private readonly movingIntercept = false) {}

  update(positions: readonly SquadPosition[], commands: ReadonlyMap<string, RegimentCommand>, terrain: BattleTerrain, time: number, dt: number) {
    if (terrain.highland) return;
    const refresh = time >= this.nextPlan;
    if (refresh) this.nextPlan = time + aiTiming.cavalryRefresh;
    for (const group of positions) {
      const { squad, living } = group, id = squad.regimentId;
      if (!id || squad.holdArea || squad.kind !== "cavalry" || this.finished.has(id)) continue;
      const cmd = commands.get(id);
      if (!cmd) continue;
      const passage = terrain.passages?.squads.has(squad.id);
      if (passage && !this.rules.handoff) { this.routes.delete(id); continue; }
      const center = average(living);
      const enemy = positions.filter(p => p.squad.team !== squad.team);
      const handoff = (blocked: boolean) => {
        const lastRoute = this.routes.get(id);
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
        cmd.mountedContact = { forward, until: time + (blocked ? 0 : tailSeconds), rejoin: this.rules.handoff === "rejoin",
          individualMelee: this.rules.individualMelee };
        cmd.flankManeuver = undefined;
        cmd.targetSquad = nearest?.squad.id;
      };
      if (passage) { handoff(true); continue; }
      if (living.some(u => u.chargeSpent) || enemy.some(p => p.living.some(v =>
        living.some(u => gap(u, v) < u.stats.radius + v.stats.radius + 4 && terrain.canAttack(u, v, false))))) {
        const line=this.lines.get(id);
        const wedge=this.routes.get(id)?.concentrated ? this.wedges.get(id) : undefined;
        if(!line && !wedge) { handoff(false); continue; }
        let until=this.tails.get(id);
        if(until===undefined) {
          until=time+this.rules.stallSeconds;
          this.tails.set(id,until);
        }
        cmd.mountedContact={forward:line?.forward ?? wedge!.axis,until,rejoin:true,retainMarch:true,
          individualMelee:this.rules.individualMelee};
        if(time>=until || living.every(u=>u.chargeSpent)) { handoff(true); continue; }
      }
      const bodies = positions.filter(p => p !== group).flatMap(p => p.living);
      let plan = this.routes.get(id);
      let invalidated = false;
      if (plan && (!enemy.some(e => e.squad.id === plan!.enemy) || plan.revision !== terrain.navigation.revision)) {
        if(this.tails.has(id)) { handoff(true); continue; }
        this.routes.delete(id); plan = undefined;
        if (this.movingIntercept) {
          this.wedges.delete(id);
          invalidated = true;
        }
        this.lines.delete(id);
        this.lineOrigins.delete(id);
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
          ? this.find(group,center,enemy,bodies,terrain,time) : undefined;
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
        } else if (time - plan.lastProgress > this.rules.stallSeconds) {
          // The normal frontage can take over without a retreat or another run-up.
          handoff(true); continue;
        }
      }
      if (!plan && (refresh || invalidated)) {
        plan = this.find(group, center, enemy, bodies, terrain, time);
        if (plan) this.routes.set(id, plan);
      }
      if (!plan) continue;
      const target = enemy.find(e => e.squad.id === plan!.enemy)!;
      if (this.intercept && plan.closing && !plan.track?.active && refresh && !this.tails.has(id) &&
          terrain.canMove(center,target,living[0].stats.radius)) plan.path[0]=average(target.living);
      const point = plan.path[0];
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
      if(this.rules.impactLine && !line && !plan.concentrated && plan.path.length===1) {
        const d=gap(center,point)||1;
        const forward={x:(point.x-center.x)/d,y:(point.y-center.y)/d};
        const available=enemy.flatMap(p=>p.living).filter(u=>gap(u,target)<radius*30);
        const edge=Math.min(...available.map(u=>(u.x-center.x)*forward.x+(u.y-center.y)*forward.y));
        const advanceSeconds=target.squad.kind==="archer"?2.2:2;
        if(edge>radius*3 && edge<living[0].stats.speed*advanceSeconds+radius*3) {
          plan.concentrated = this.rules.conditionalLine && crowdedChargeFront(living,center,forward,enemy,edge,terrain);
          if (!plan.concentrated) line=lineFor(living,center,forward,available,terrain,time);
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
      cmd.flankManeuver = { side: plan.side, phase: "march", center, offsets,
        ...(this.rules.wedge?{slotLead:living[0].stats.radius*2}:{}),
        ...(this.rules.impactLine?{mountedApproach:true}:{}),
        ...(line?{impactLine:true}:{}),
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
    terrain: BattleTerrain, time: number): Approach | undefined {
    const offsets = new Map(group.living.map(u => [u.id, { x: u.x - origin.x, y: u.y - origin.y }]));
    const extent = Math.max(...group.living.map(u => Math.abs(u.x - origin.x) + u.stats.radius));
    const archers = enemy.filter(p => p.squad.kind === "archer").sort((a,b)=>gap(a,origin)-gap(b,origin)).slice(0,3);
    let best: Approach | undefined, score = Infinity;
    const closest=this.rules.wedge ? enemy.slice().sort((a,b)=>gap(a,origin)-gap(b,origin))[0] : undefined;
    for (const archer of [...new Set(closest?[...archers,closest]:archers)]) {
      if (best && archer.squad.kind!=="archer") continue;
      const goal = average(archer.living);
      const direction = group.squad.team === 0 ? -1 : 1;
      const initial = gap(origin, goal);
      if (initial <= 1) continue;
      const approach = (from: Point) => {
        const dx = (goal.x - from.x) / (gap(from, goal) || 1), dy = (goal.y - from.y) / (gap(from, goal) || 1);
        const nose = Math.max(...group.living.map(u => (u.x - origin.x) * dx + (u.y - origin.y) * dy + u.stats.radius));
        return { x: goal.x - dx * (nose + 25), y: goal.y - dy * (nose + 25) };
      };
      const near = bodies.filter(u => (u.y - origin.y) * direction > -40 &&
        (goal.y - u.y) * direction > -50 && Math.abs(u.x - goal.x) < 300);
      for (const side of [-1, 1] as const) {
        const outside = side * (Math.max(side * goal.x, ...near.map(u => side * u.x + u.stats.radius)) + extent + this.rules.laneMargin);
        const shoulder = { x: outside, y: goal.y - direction * 15 };
        const lip = { x: outside, y: origin.y + direction * Math.min(45, initial * .22) };
        for (const path of [[approach(origin)], [shoulder, approach(shoulder)], [lip, shoulder, approach(shoulder)]]) {
          let length = 0, last = origin;
          for (const point of path) { length += gap(last, point); last = point; }
          if (length > initial * this.rules.detourRatio || length >= score ||
              !corridor(origin, offsets, group.living, path, bodies, terrain)) continue;
          score = length;
          best = { ...(this.movingIntercept ? {track:{last:goal,origin:goal,count:archer.living.length}} : {}),
            enemy: archer.squad.id, side, path, offsets, bestGap: gap(origin, path[0]),
            lastProgress: time, revision: terrain.navigation.revision };
        }
      }
    }
    return best;
  }
}
