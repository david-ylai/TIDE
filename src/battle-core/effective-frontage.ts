import { pairedPhases,reuseFront,type FrontPlan } from "./front-schedule";
import { FrontSpace,WindowClaims } from "./front-space";
import type { MovementMark } from "./observation";
import type { ContactPlanner, LineOrder } from "./contact-line";
import type { Point, Soldier } from "./domain";
import type { RegimentCommand } from "./regiment-formation";
import type { SpatialIndex } from "./spatial-index";
import type { SquadPosition } from "./squad-tactics";
import type { BattleTerrain } from "./terrain";
import { attackWindows, frontageDistance as distance, projection as dot, reachWindow, type WindowRoute } from "./frontage-windows";
import { pressureLegClear, scoutPressure, type PressureRoute } from "./frontage-pressure";
import { twoRankFront } from "./two-rank-front";
import { contactEnvelope } from "./contact-envelope";
import { SharedFrontage, type SharedFrontageRules } from "./shared-frontage";
import { FrontBearing, type DynamicFrontageRules } from "./front-bearing";
import { FrontRecovery } from "./front-recovery";
import { behaviorOf, legalThrust } from "./melee-behavior";
import type { BattleRules } from "./rules";
import { Envelopment, FrontRank, pikePocket, nearbyShields } from "./soldier-ai/soldier-ai";

type Stage = NonNullable<LineOrder["stage"]>;
type Claim = { point: Point; radius: number; owner?: number };
const center = (units: readonly Point[]) => units.reduce((a, p) =>
  ({ x: a.x + p.x / units.length, y: a.y + p.y / units.length }), { x: 0, y: 0 });
const basis = (a: Point, b: Point) => {
  const d = distance(a, b) || 1;
  const forward = { x: (b.x - a.x) / d, y: (b.y - a.y) / d };
  return { forward, side: { x: -forward.y, y: forward.x } };
};
const offset = (p: Point, f: Point, s: Point, x: number, y: number): Point =>
  ({ x: p.x + s.x * x + f.x * y, y: p.y + s.y * x + f.y * y });

/** Normal formation march, then shared local frontage, without army-level rerouting. */
export class EffectiveFrontage implements ContactPlanner {
  readonly stable = true;
  readonly activeFronts = true;
  private readonly orders = new Map<number, LineOrder>();
  private readonly zones = new Map<number, number>();
  private readonly frameAxes = new Map<number, Point>();
  readonly firstMountedOpponent?: Map<number, number>;
  private readonly contacted = new Set<number>();
  private readonly firstContact = new Map<number, number>();
  private readonly routes = new Map<number, WindowRoute>();
  private readonly pressure = new Map<number, PressureRoute>();
  private readonly observedFoes = new Map<number, readonly Soldier[]>();
  private readonly openings = new Map<number, { point: Point; expires: number }[]>();
  private readonly planned = new Map<number, { expires: number; topology: string; plan?: FrontPlan; orders: Map<number, LineOrder> }>();
  private axis?: ReturnType<typeof basis>;
  private phases?:Map<number,number>;
  private largeBattle?:boolean;
  private terrainRevision = -1;
  private readonly shared?: SharedFrontage;
  private readonly bearing?: FrontBearing;
  private readonly recovery?: FrontRecovery;
  private readonly maneuvers?: Envelopment[];
  inspectManeuvers() { return this.maneuvers?.flatMap(m=>m.inspect())??[]; }
  private readonly ranks?: FrontRank[];
  inspectFront() { return this.ranks?.flatMap(r=>r.inspect())??[]; }
  protectedFront(id:number) { return this.ranks?.some(r=>r.protected(id))??false; }
  private readonly continuous: boolean;
  private readonly regroup: boolean;

  constructor(private readonly softCollision: number, private readonly proactive = false, private readonly twoRanks = false,
    private readonly contactWrap = false, shared?: SharedFrontageRules, dynamic?: DynamicFrontageRules,
    readonly meleeBehaviors?: BattleRules["meleeBehaviors"], private readonly stableMountedRoute = false,
    private readonly ai?: BattleRules["soldierAI"]) {
    if (ai?.mountedReentry) this.firstMountedOpponent = new Map();
    if (ai?.envelopment) this.maneuvers=[new Envelopment(),new Envelopment()];
    if (ai?.frontRank) this.ranks=[new FrontRank(),new FrontRank()];
    this.continuous = dynamic?.continuousSupport === true;
    this.regroup = dynamic?.rejoin !== undefined;
    if (shared) this.shared = new SharedFrontage(shared, softCollision, this.continuous);
    if (dynamic) this.bearing = new FrontBearing(dynamic);
    if (dynamic?.recovery) this.recovery = new FrontRecovery(dynamic.recovery, softCollision, dynamic.rejoin, ai?.stableApproach);
  }
  get(id: number) { return this.orders.get(id); }
  inspect() {
    return [...this.orders].map(([id, order]) => {
      const axis = this.frameAxes.get(order.lineSquad);
      const reservation = order.reservation ?? this.routes.get(id)?.space ?? this.pressure.get(id)?.space;
      return { ...order, id, point: { ...order.point },
        ...(axis ? { planningAxis: { ...axis } } : {}),
        ...(reservation ? { reservation: { ...reservation } } : {}) };
    });
  }
  shouldMove(u: Soldier, order: LineOrder) {
    return !order.reason && distance(u, order.point) > u.stats.radius * .34;
  }

  update(positions: readonly SquadPosition[], commands: ReadonlyMap<string, RegimentCommand>,
    terrain: BattleTerrain, index: SpatialIndex, transit?: ReadonlySet<number>, time = 0, lethal?:ReadonlySet<number>, mark?:MovementMark) {
    this.orders.clear();
    this.frameAxes.clear();
    if (terrain.highland) { this.ranks?.forEach(r=>r.reset()); this.maneuvers?.forEach(m=>m.reset()); return; }
    // Fix the workload tier at deployment. Casualties must not switch the
    // scheduling policy back and forth during contact.
    this.largeBattle??=!!this.ai?.frontSchedule && positions.reduce((n,p)=>n+p.living.length,0)>=500;
    if(this.largeBattle && this.ai?.pairedFront)this.phases??=pairedPhases(positions);
    const space=new FrontSpace(index);
    const sides = [0, 1].map(team => positions.filter(p => p.squad.team === team));
    const bySquad = this.shared && new Map(positions.map(p => [p.squad.id, p]));
    if (!sides[0].length || !sides[1].length) { this.ranks?.forEach(r=>r.reset()); this.maneuvers?.forEach(m=>m.reset()); return; }
    this.axis ??= basis(center(sides[0]), center(sides[1]));
    const teamSide = this.axis.side;
    const flankFor = (p: SquadPosition) => p.squad.regimentId ? commands.get(p.squad.regimentId)?.flankManeuver : undefined;
    if (this.terrainRevision !== terrain.navigation.revision) {
      this.planned.clear();
      this.routes.clear();
      this.pressure.clear();
      this.terrainRevision = terrain.navigation.revision;
    }
    for (const team of [0, 1] as const) {
      const teamForward = team === 0 ? this.axis.forward : { x: -this.axis.forward.x, y: -this.axis.forward.y };
      const other = team === 0 ? 1 : 0;
      const groups = sides[team].filter(p => p.squad.regimentId &&
        (p.squad.kind === "infantry" || behaviorOf(this, p.squad)?.supportFromRear ||
          p.squad.kind === "cavalry" && commands.get(p.squad.regimentId)?.mountedContact?.rejoin) &&
        !p.squad.holdArea && !transit?.has(p.squad.id) &&
        (flankFor(p)?.phase !== "march" || commands.get(p.squad.regimentId)?.mountedContact?.retainMarch) &&
        p.living.some(u => u.stats.speed > 0 && !u.garrison)).flatMap(p => {
        const mounted = commands.get(p.squad.regimentId!)?.mountedContact;
        if (!mounted?.individualMelee) return [p];
        const living = p.living.filter(u => u.chargeSpent);
        return living.length ? [{ ...p, living }] : [];
      });
      const ready = new Set<number>();
      const claimed: Claim[] = [];
      const detachedStale = new Set<number>();
      for (const p of groups) for (const u of p.living) {
        if (!index.nearby(u.x, u.y, terrain.attackRange(u), other).some(e =>
          e.hp > 0 && distance(u, e) <= terrain.attackRange(u) + e.stats.radius && terrain.canAttack(u, e, false) &&
          legalThrust(behaviorOf(this, u), u, e, index))) continue;
        ready.add(u.id);
        claimed.push({ point: u, radius: terrain.friendlyRadius(u), owner: u.id });
      }
      for (const p of groups) {
        const actual = center(p.living), id = p.squad.id;
        const joining = p.squad.regimentId && commands.get(p.squad.regimentId)?.joiningZone;
        const localReach = this.continuous && this.contacted.has(id) ? 14 : 4.5;
        const threatenedNearby = joining && p.living.some(u => ready.has(u.id) ||
          index.nearby(u.x, u.y, u.stats.radius * localReach, other).some(v =>
            v.hp > 0 && distance(u, v) < u.stats.radius * localReach && terrain.canAttack(u, v, false)));
        if (joining && !threatenedNearby) {
          this.bearing?.forget(id);
          if (!this.continuous) {
            this.contacted.delete(id);
            this.firstContact.delete(id);
          }
          this.planned.delete(id);
          this.openings.delete(id);
          this.observedFoes.delete(id);
          for (const u of p.living) {
            this.routes.delete(u.id);
            this.pressure.delete(u.id);
            if (!this.regroup) this.recovery?.reset(u.id);
          }
          continue;
        }
        const flank = flankFor(p);
        const mounted = p.squad.regimentId ? commands.get(p.squad.regimentId)?.mountedContact : undefined;
        const initialForward = mounted?.individualMelee ? mounted.forward : flank?.forward ?? mounted?.forward ?? teamForward;
        const canDefend = p.living.some(u => ready.has(u.id));
        const wasInContact = this.contacted.has(id);
        // Before first contact, formation march owns the route. The ready
        // check above still runs at full rate, including on first contact.
        if(this.largeBattle && this.contactWrap && !wasInContact && !canDefend && !mounted)continue;
        const nearby = index.nearby(actual.x, actual.y, this.contactWrap ? 124 : 102, other)
          .filter(e => e.hp > 0 && terrain.canAttack(actual, e, false));
        const contactTime = this.firstContact.get(id) ?? time;
        const changed = this.bearing && wasInContact && time - contactTime >= .45 ?
          this.bearing.update(id, actual, nearby.filter(e => p.living.some(u => distance(u, e) <= 78)), initialForward, time) : undefined;
        if (changed?.changed) this.planned.delete(id);
        const forward = changed?.forward ?? initialForward;
        const handedness = !flank && team === 1 ? -1 : 1;
        const side = flank || mounted || forward !== initialForward ? { x: -forward.y * handedness, y: forward.x * handedness } : teamSide;
        if (!this.zones.has(id)) this.zones.set(id, dot(actual, side));
        const lane = this.contactWrap ? dot(actual, side) : this.zones.get(id)!;
        const radius = Math.max(...p.living.map(u => u.stats.radius));
        const style = behaviorOf(this, p.squad);
        const width = Math.min(Math.max(42, ...p.living.map(u => Math.abs(u.slotX) + 25)),
          style ? radius * style.cohesionRadii : Infinity);
        const foes = nearby
          .filter(e => Math.abs(dot(e, side) - lane) <= width + radius * (this.contactWrap ? 6 : 2))
          .sort((a, b) => dot(a, forward) - dot(b, forward) || a.id - b.id);
        if (!foes.length && !canDefend) { this.planned.delete(id); continue; }
        // Only threshold comparisons follow. Once inside the close band
        // there is no need to measure the rest of the enemy formation.
        let closest=Infinity;
        if(!canDefend)for(const e of foes){
          for(const u of p.living)closest=Math.min(closest,distance(u,e));
          if(closest<=35)break;
        }
        const infantryClose = closest <= 35 || canDefend;
        if (this.contactWrap) {
          // Leave all pre-contact movement to the normal formation march.
          if (!wasInContact && !canDefend && !mounted) continue;
          if ((canDefend || mounted) && !wasInContact) this.firstContact.set(id, time);
        }
        if (infantryClose || mounted?.individualMelee) this.contacted.add(id);
        if (!infantryClose && !(wasInContact && closest <= (this.proactive ? 80 : 49)) && closest > 53) continue;
        if (!this.contactWrap && !infantryClose && !wasInContact && !terrain.definition.obstacles.length &&
            !groups.some(q => q !== p && dot(q, forward) > dot(p, forward) + radius * 2 &&
              Math.abs(dot(q, side) - lane) < width)) {
          this.prepare(p, actual, forward, side, radius, terrain);
          continue;
        }
        const stage: Stage = infantryClose || closest <= 49 ? "engage" : "breakthrough";
        const stale = new Set<number>();
        if (this.recovery) {
          const live = new Set(foes.map(e => e.id));
          for (const u of p.living) {
            const assigned = this.routes.get(u.id)?.target ?? this.pressure.get(u.id)?.target;
            if (assigned !== undefined && !live.has(assigned)) {
              stale.add(u.id);
              if (this.regroup) detachedStale.add(u.id);
              this.releaseOrder(u);
            }
          }
        }
        this.frameAxes.set(id, forward);
        this.engage(p, foes, lane, actual, forward, side, radius, width, ready, claimed, terrain, index, space, time, stage,
          !!mounted?.individualMelee, this.largeBattle && !mounted && p.squad.kind!=="cavalry", stale.size>0);
        if (!this.regroup) for (const u of p.living)
          this.applyRecovery(u, actual, index, terrain, claimed, time, ready.has(u.id), stale.has(u.id));
        if (bySquad && this.shared) {
          const committed = this.recovery ? new Set([...ready, ...p.living.filter(u => {
            const order = this.orders.get(u.id);
            return order?.reengaging || order?.role === "pike";
          }).map(u => u.id)]) : ready;
          for (const leg of this.shared.offer(p, groups, bySquad, commands, this.continuous ? ready : committed, terrain, index, claimed, time, committed)) {
            this.put(leg.unit, "rank", "engage", leg.point, undefined, true, this.orders.get(leg.unit.id)?.row);
          }
        }
      }
      // A soldier from a formation that has seen combat is eligible even
      // when its current frontage planner produced no orders this tick.
      if (this.regroup) for (const group of groups) {
        if (!this.contacted.has(group.squad.id)) continue;
        const actual = center(group.living);
        const cmd = commands.get(group.squad.regimentId!);
        const first = this.firstMountedOpponent?.get(group.squad.id);
        const reenter = first !== undefined && !sides[other].some(p => p.squad.id === first);
        for (const u of group.living)
          this.applyRecovery(u, actual, index, terrain, claimed, time, ready.has(u.id), detachedStale.has(u.id),
            !!cmd?.mountedContact?.individualMelee, reenter ? cmd?.targetSquad : undefined);
      }
      mark?.("fill");
      const expired=this.ranks?.[team].update(groups,commands,this.frameAxes,ready,this.orders,
        terrain,index,Math.round(time*20),this.softCollision,lethal);
      mark?.("envelopment");
      if(this.ranks) this.maneuvers?.[team].update(groups,commands,this.frameAxes,ready,this.orders,
        this.ranks[team],terrain,index,Math.round(time*20),this.softCollision,sides[other]);
      mark?.("front");
      if(expired?.size) for(const p of groups) for(const u of p.living) if(expired.has(u.id)) {
        // Wake this soldier only. Other members retain valid paths and slots.
        u.thinkAt=0;
      }
    }
  }

  private applyRecovery(u: Soldier, actual: Point, index: SpatialIndex, terrain: BattleTerrain,
    claimed: Claim[], time: number, ready: boolean, stale: boolean, trackProgress = false, reentryTarget?: number) {
    if (!this.recovery) return;
    const repair = this.recovery.order(u, actual, index, terrain, claimed, time, ready, stale,
      behaviorOf(this, u)?.cohesionRadii, trackProgress || !!this.ai?.recovery && u.kind !== "cavalry", this.stableMountedRoute && trackProgress, reentryTarget);
    if (repair.release || repair.leg) {
      this.releaseOrder(u);
      for (let i = claimed.length - 1; i >= 0; i--) if (claimed[i].owner === u.id) claimed.splice(i, 1);
    }
    if (repair.leg) {
      const { advance, space, foe } = repair.leg;
      claimed.push({ point: space, radius: terrain.friendlyRadius(u), owner: u.id });
      this.orders.set(u.id, { lineSquad: u.squad, row: 0, role: "rank", stage: "engage", point: { ...advance },
        pressure: true, reservation: { ...space }, approachTarget: foe.id, reengaging: true, idleSeconds: repair.idleSeconds });
    } else if (repair.idleSeconds && this.orders.get(u.id)?.reason) {
      this.orders.set(u.id, { ...this.orders.get(u.id)!, idleSeconds: repair.idleSeconds });
    }
  }

  private releaseOrder(u: Soldier) {
    this.routes.delete(u.id);
    this.pressure.delete(u.id);
    this.planned.get(u.squad)?.orders.delete(u.id);
  }

  private prepare(p: SquadPosition, actual: Point, forward: Point, side: Point, radius: number, terrain: BattleTerrain) {
    const width = Math.max(...p.living.map(u => Math.abs(u.slotX))) * 2;
    const stride = radius * 2 + .8;
    const columns = Math.max(3, Math.floor(width / stride) + 3);
    const sorted = [...p.living].sort((a, b) => Math.abs(a.slotY) - Math.abs(b.slotY) || a.slotX - b.slotX || a.id - b.id);
    if (!terrain.canMove(actual, offset(actual, forward, side, 0, stride), columns * stride * .5)) return;
    const depth = (Math.ceil(sorted.length / columns) - 1) * stride * .5;
    for (let begin = 0; begin < sorted.length; begin += columns) {
      const row = sorted.slice(begin, begin + columns).sort((a, b) => a.slotX - b.slotX || a.id - b.id);
      row.forEach((u, i) => this.put(u, "rank", "prepare",
        offset(actual, forward, side, (i - (row.length - 1) / 2) * stride, depth + stride - Math.floor(begin / columns) * stride)));
    }
  }

  private engage(p: SquadPosition, foes: readonly Soldier[], lane: number, actual: Point, forward: Point,
    side: Point, radius: number, width: number, ready: ReadonlySet<number>, claimed: Claim[],
    terrain: BattleTerrain, index: SpatialIndex, space:FrontSpace, time: number, stage: Stage, preferNearContact: boolean, stagger:boolean, stale:boolean) {
    const id = p.squad.id;
    const live = new Map(foes.map(u => [u.id, u]));
    const followThrough = this.contactWrap && time < (this.firstContact.get(id) ?? time) + .45;
    const tick=Math.round(time*20);
    const topology = stagger ? "" : `${stage}:${p.living.length}:${foes.map(e => e.id).sort((a, b) => a - b).join(",")}${followThrough ? ":close-up" : ""}`;
    const saved = this.planned.get(id);
    const reachedLeg = !stagger && this.proactive && p.living.some(u => {
      const order = saved?.orders.get(u.id);
      return order?.pressure && !ready.has(u.id) && !this.shouldMove(u, order);
    });
    const obstructedLeg = !stagger && this.contactWrap && p.living.some(u => saved?.orders.get(u.id)?.pressure &&
      u.movementWait === "body" && !ready.has(u.id));
    const reuse=stagger ? saved?.plan && reuseFront(saved.plan,this.phases ? this.phases.get(id)??0 : id,
      tick,stage,followThrough,p.living,ready,foes,stale,this.ai?.pairedFront==="fast")
      : saved && !saved.plan && saved.expires > time && saved.topology === topology && !reachedLeg && !obstructedLeg;
    if (saved && reuse) {
      for (const u of p.living) {
        const route = this.routes.get(u.id), order = saved.orders.get(u.id);
        if(stagger && order?.role==="pike" && order.reservation && !ready.has(u.id))
          claimed.push({ point:order.reservation,radius:terrain.friendlyRadius(u),owner:u.id });
        if(ready.has(u.id))saved.plan?.ready.add(u.id);
        if (ready.has(u.id)) this.put(u, this.twoRanks && order?.wing ? "outer" : "rank", "engage", u,
          undefined, false, this.twoRanks ? order?.row : undefined, this.twoRanks ? order?.wing : undefined);
        else if (order) this.orders.set(u.id, order);
        if (route && !ready.has(u.id)) claimed.push({ point: route.space, radius: terrain.friendlyRadius(u), owner: u.id });
        if (order?.pressure && !ready.has(u.id)) {
          claimed.push({ point: order.point, radius: terrain.friendlyRadius(u), owner: u.id });
          const pressure = this.pressure.get(u.id);
          if (pressure) claimed.push({ point: pressure.space, radius: terrain.friendlyRadius(u), owner: u.id });
        }
      }
      return;
    }
    const range = Math.max(...p.living.map(u => terrain.attackRange(u)));
    const style = behaviorOf(this, p.squad);
    const front = foes[0];
    const end = front ? dot(front, forward) + radius * (stage === "breakthrough" && !this.proactive ? 3 : 1.8) :
      dot(actual, forward) + 30;
    let openings = this.openings.get(id) ?? [];
    if (this.proactive) {
      openings = openings.filter(v => v.expires > time);
      for (const enemy of this.observedFoes.get(id) ?? []) {
        if (enemy.hp <= 0) openings.push({ point: { x: enemy.x, y: enemy.y }, expires: time + 1.2 });
      }
      this.observedFoes.set(id, foes);
      this.openings.set(id, openings);
    }
    const accepts = (q: Point) => Math.abs(dot(q, side) - lane) < width && dot(q, forward) <= end &&
      distance(q, actual) < 80;
    const friendlyRadius = Math.max(...p.living.map(u => terrain.friendlyRadius(u)));
    const checks=new WindowClaims(claimed,this.softCollision);
    let candidates:ReturnType<typeof attackWindows>|undefined;
    const windows = () => candidates ??= attackWindows(radius, range, foes, forward, accepts, terrain, space, this.softCollision, false, friendlyRadius);
    const reachInRanks = range / (2 * radius * this.softCollision);
    const rankCount = p.squad.kind === "cavalry"
      ? reachInRanks >= 3 ? 3 : reachInRanks >= 2 || preferNearContact ? 2 : 1
      : style?.ranks ?? 2;
    const face = this.twoRanks ? twoRankFront(p.living, foes, forward, side, lane, width, radius, range, terrain, rankCount) : undefined;
    const envelope = this.contactWrap && !followThrough ? contactEnvelope(foes, forward, side, radius) : undefined;
    const acceptsWing = (q: Point, opening?: Point) => !!envelope &&
      distance(q, actual) < Math.min(103, style ? radius * style.wingRadii : Infinity) && envelope.accepts(q, opening);
    let outerWindows: ReturnType<typeof attackWindows> | undefined;
    const acceptsPressure = (q: Point, opening?: Point, wing = false) => {
      const depth = dot(q, forward);
      return Math.abs(dot(q, side) - lane) < width + radius * (wing ? 3.6 : 1.8) && distance(q, actual) < 80 &&
        (depth <= end || !!opening && Math.abs(dot(q, side) - dot(opening, side)) < radius * 1.7 &&
          depth <= Math.min(end + radius * 2, dot(opening, forward) + radius * 2.4));
    };
    const rowOf = (unit: Soldier) => face ? face.ranks.get(unit.id) ?? rankCount + 1 : 0;
    const ranked = [...p.living].sort((a, b) => rowOf(a) - rowOf(b) ||
      Number(this.routes.has(b.id) || this.pressure.has(b.id)) -
      Number(this.routes.has(a.id) || this.pressure.has(a.id)) ||
      (front ? distance(a, front) - distance(b, front) : 0) || a.id - b.id);
    for (const u of ranked) {
      const row = rowOf(u);
      const priorPressure = this.pressure.get(u.id);
      const oldWing = priorPressure?.wing ?? (this.twoRanks ? saved?.orders.get(u.id)?.wing : undefined);
      const wing = followThrough ? undefined : row > rankCount || this.contactWrap && oldWing ? face : undefined;
      if (ready.has(u.id)) {
        this.routes.delete(u.id);
        this.pressure.delete(u.id);
        this.put(u, oldWing ? "outer" : "rank", "engage", u, undefined, false, row, oldWing);
        continue;
      }
      const old = this.routes.get(u.id);
      if (preferNearContact) {
        const target = old && live.get(old.target);
        const retained = old && target && distance(old.space, target) <= terrain.attackRange(u) + target.stats.radius &&
          terrain.canAttack(old.space, target, false) ? old.space : undefined;
        const route = retained && old && accepts(retained) && distance(u, retained) > radius * .34 &&
          !claimed.some(c => distance(c.point, retained) < (c.radius + terrain.friendlyRadius(u)) * this.softCollision) &&
          pressureLegClear(u, u, retained, terrain, space, this.softCollision) ?
          { ...old, advance: retained } :
          reachWindow(u, windows(), claimed, terrain, space, accepts, this.softCollision, retained, true, radius * 5, checks);
        if (route) {
          this.routes.set(u.id, route);
          this.pressure.delete(u.id);
          claimed.push({ point: route.space, radius: terrain.friendlyRadius(u), owner: u.id });
          this.put(u, "rank", stage, route.advance, undefined, false, row);
          continue;
        }
      }
      const opening = this.proactive && front ? openings
        .filter(v => distance(u, v.point) < radius * 6 && dot(u, forward) <= dot(v.point, forward) + radius)
        .sort((a, b) => distance(u, a.point) - distance(u, b.point))[0]?.point : undefined;
      if (style?.supportFromRear) {
        const guards = nearbyShields(u, index, radius, forward, ready, this.ai);
        for (const guard of guards) {
          const pocket = pikePocket(u, guard, forward, index, terrain,
            claimed.filter(claim => claim.owner !== u.id && claim.owner !== guard.id).map(claim => claim.point),
            style, this.softCollision);
          if (!pocket) continue;
          claimed.push({ point: pocket.point, radius: terrain.friendlyRadius(u), owner: u.id });
          this.orders.set(u.id, { lineSquad: u.squad, row, role: "pike", stage, pressure: true,
            point: pocket.approach ?? pocket.point, guard: guard.id, reservation: pocket.point });
          break;
        }
        if (this.orders.get(u.id)?.role === "pike") continue;
      }
      const retainLeg = priorPressure && front && distance(u, priorPressure.advance) > u.stats.radius * .34 &&
        (!wing || !!priorPressure.wing) && (envelope && priorPressure.wing ? acceptsWing(priorPressure.advance, opening) :
          acceptsPressure(priorPressure.advance, opening, !!priorPressure.wing)) &&
        !claimed.some(c => distance(c.point, priorPressure.advance) < (c.radius + terrain.friendlyRadius(u)) * this.softCollision) &&
        pressureLegClear(u, u, priorPressure.advance, terrain, space, this.softCollision);
      if (retainLeg) {
        this.setPressure(u, priorPressure, stage, claimed, terrain, row);
        continue;
      }
      if (this.contactWrap && !wing && old && live.has(old.target) &&
          distance(u, old.advance) > u.stats.radius * .34 && accepts(old.advance) &&
          pressureLegClear(u, u, old.advance, terrain, space, this.softCollision)) {
        claimed.push({ point: old.space, radius: terrain.friendlyRadius(u), owner: u.id });
        this.put(u, "rank", stage, old.advance, undefined, false, row);
        continue;
      }
      if (wing) {
        const edges = envelope?.bandAt(u);
        const lateral = dot(u, side);
        const outward = edges ? (lateral < edges.left - radius * .40 ? -1 : lateral > edges.right + radius * .40 ? 1 : 0) : 0;
        const wingAccepts = (q: Point) => envelope ? acceptsWing(q, opening) : acceptsPressure(q, opening, true);
        const direct = outward && envelope && dot(u, forward) >= envelope.front - radius ? reachWindow(u,
          outerWindows ??= attackWindows(radius, range, foes, forward, q => acceptsWing(q), terrain, space,
            this.softCollision, true, friendlyRadius), claimed, terrain, space, wingAccepts,
          this.softCollision, undefined, true, radius * 3.4, checks) : undefined;
        if (direct && outward) {
          this.setPressure(u, { advance: direct.advance, space: direct.space, direction: outward, wing: outward, target: direct.target },
            stage, claimed, terrain, row);
          continue;
        }
        const travel = u.moving ? u.intendedTravel : undefined;
        const traffic = { [-1]: 0, [1]: 0 };
        if (envelope) for (const ally of p.living) {
          const sign = this.pressure.get(ally.id)?.wing;
          if (sign && ally.id !== u.id && distance(ally, u) < radius * 9) traffic[sign]++;
        }
        const guide = envelope ? { ...wing, edgeAt: envelope.bandAt, front: envelope.front, travel,
          traffic: (sign: -1 | 1) => traffic[sign] } : wing;
        const push = scoutPressure(u, foes, forward, side, wingAccepts, claimed,
          terrain, space, this.softCollision, oldWing, opening, guide) ?? (envelope ? scoutPressure(u, foes, forward,
          side, wingAccepts, claimed.filter(c => distance(c.point, u) < radius * 2.8),
          terrain, space, this.softCollision, oldWing, opening, guide, .95) : undefined);
        if (push) this.setPressure(u, push, stage, claimed, terrain, row);
        else {
          this.routes.delete(u.id);
          this.pressure.delete(u.id);
          this.put(u, "reserve", stage, u, "blocked", false, row);
        }
        continue;
      }
      const target = old && live.get(old.target);
      const retained = old && target && accepts(old.space) && terrain.canAttack(old.space, target, false) &&
        distance(old.space, target) <= terrain.attackRange(u) + target.stats.radius ? old.space : undefined;
      let route = opening ? undefined : reachWindow(u, windows(), claimed, terrain, space, accepts, this.softCollision,
        retained, this.proactive, this.proactive ? radius * 3.2 : undefined, checks);
      if (!route && this.proactive) {
        const legalFollow = (q: Point) => acceptsPressure(q, opening) &&
          (!followThrough || Math.abs(dot(q, side) - dot(u, side)) < radius * 2.35);
        const push = scoutPressure(u, foes, forward, side, legalFollow, claimed, terrain, space,
          this.softCollision, priorPressure?.direction, opening) ?? (this.contactWrap ? scoutPressure(u, foes,
          forward, side, legalFollow, claimed, terrain, space, this.softCollision, priorPressure?.direction, opening,
          undefined, .95) : undefined);
        if (push) { this.setPressure(u, push, stage, claimed, terrain, row); continue; }
        route = reachWindow(u, windows(), claimed, terrain, space, accepts, this.softCollision, retained, false, undefined, checks);
      }
      this.pressure.delete(u.id);
      if (!route) {
        this.routes.delete(u.id);
        this.put(u, "reserve", stage, u, windows().length ? "blocked" : "no-window", false, row);
        continue;
      }
      this.routes.set(u.id, route);
      claimed.push({ point: route.space, radius: terrain.friendlyRadius(u), owner: u.id });
      this.put(u, "rank", stage, route.advance, undefined, false, row);
    }
    const plan=stagger ? {tick,stage,closeUp:followThrough,members:p.living.slice(),foes,
      ready:new Set(p.living.filter(u=>ready.has(u.id)).map(u=>u.id))} : undefined;
    this.planned.set(id, { expires: time + .18, topology, plan,
      orders: new Map(p.living.map(u => [u.id, this.orders.get(u.id)!])) });
  }

  private setPressure(u: Soldier, route: PressureRoute, stage: Stage, claimed: Claim[], terrain: BattleTerrain, row = 0) {
    this.routes.delete(u.id);
    this.pressure.set(u.id, route);
    const radius = terrain.friendlyRadius(u);
    claimed.push({ point: route.advance, radius, owner: u.id }, { point: route.space, radius, owner: u.id });
    this.put(u, route.wing ? "outer" : "rank", stage, route.advance, undefined, true, row, route.wing);
  }

  private put(u: Soldier, role: LineOrder["role"], stage: Stage, point: Point, reason?: LineOrder["reason"],
    pressure = false, row = 0, wing?: number) {
    this.orders.set(u.id, { lineSquad: u.squad, row, role, stage, point: { x: point.x, y: point.y }, reason,
      ...(pressure ? { pressure: true } : {}), ...(wing ? { wing } : {}) });
  }
}
