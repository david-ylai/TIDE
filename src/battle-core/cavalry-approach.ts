import type { Point, Soldier } from "./domain";
import type { RegimentCommand } from "./regiment-formation";
import type { SquadPosition } from "./squad-tactics";
import type { BattleTerrain } from "./terrain";
import { segmentDistance } from "./contact-space";

export interface CavalryTrialRules {
  readonly handoff?: "contact" | "rejoin";
  readonly speedGain: number;
  readonly detourRatio: number;
  readonly laneMargin: number;
  readonly stallSeconds: number;
  readonly contactMargin: number;
}

type Approach = { enemy: number; side: -1 | 1; path: Point[]; offsets: Map<number, Point>;
  bestGap: number; lastProgress: number; revision: number; closing?: boolean };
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
        const radius = (rider.stats.radius + body.stats.radius) *
          (rider.team === body.team ? terrain.localBodyClearance?.friendly ?? .92 : terrain.opposingPathScale);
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
  private nextPlan = 0;
  constructor(private readonly rules: CavalryTrialRules) {}

  update(positions: readonly SquadPosition[], commands: ReadonlyMap<string, RegimentCommand>, terrain: BattleTerrain, time: number) {
    if (terrain.highland) return;
    const refresh = time >= this.nextPlan;
    if (refresh) this.nextPlan = time + .35;
    for (const group of positions) {
      const { squad, living } = group, id = squad.regimentId;
      if (!id || squad.kind !== "cavalry" || this.finished.has(id)) continue;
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
        if (!this.rules.handoff) return;
        const nearest = enemy.slice().sort((a,b)=>gap(center,a)-gap(center,b))[0];
        const front = enemy.find(p => p.squad.id === lastRoute?.enemy) ?? nearest;
        const distance = front ? gap(front,center) : 0;
        const forward = front && distance > 1 ?
          { x: (front.x-center.x)/distance, y: (front.y-center.y)/distance } :
          { x: Math.sin(cmd.heading), y: -Math.cos(cmd.heading) };
        const depths = living.map(u => u.x*forward.x + u.y*forward.y);
        const depth = Math.max(...depths)-Math.min(...depths)+living[0].stats.range;
        const window = Math.min(this.rules.stallSeconds, depth / Math.max(1,living[0].stats.speed));
        cmd.mountedContact = { forward, until: time + (blocked ? 0 : window), rejoin: this.rules.handoff === "rejoin" };
        cmd.flankManeuver = undefined;
        cmd.targetSquad = nearest?.squad.id;
      };
      if (passage) { handoff(true); continue; }
      if (living.some(u => u.chargeSpent) || enemy.some(p => p.living.some(v =>
        living.some(u => gap(u, v) < u.stats.radius + v.stats.radius + 4 && terrain.canAttack(u, v, false))))) {
        handoff(false); continue;
      }
      const bodies = positions.filter(p => p !== group).flatMap(p => p.living);
      let plan = this.routes.get(id);
      if (plan && (!enemy.some(e => e.squad.id === plan!.enemy) || plan.revision !== terrain.navigation.revision)) {
        this.routes.delete(id); plan = undefined;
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
      if (!plan && refresh) {
        plan = this.find(group, center, enemy, bodies, terrain, time);
        if (plan) this.routes.set(id, plan);
      }
      if (!plan) continue;
      const target = enemy.find(e => e.squad.id === plan!.enemy)!;
      const point = plan.path[0];
      const distance = gap(center, target) || 1;
      cmd.targetSquad = target.squad.id;
      cmd.waiting = false;
      cmd.destination = point;
      cmd.heading = Math.atan2(point.x - center.x, center.y - point.y);
      cmd.flankManeuver = { side: plan.side, phase: "march", center, offsets: plan.offsets,
        forward: { x: (target.x - center.x) / distance, y: (target.y - center.y) / distance } };
    }
  }

  private find(group: SquadPosition, origin: Point, enemy: readonly SquadPosition[], bodies: readonly Soldier[],
    terrain: BattleTerrain, time: number): Approach | undefined {
    const offsets = new Map(group.living.map(u => [u.id, { x: u.x - origin.x, y: u.y - origin.y }]));
    const extent = Math.max(...group.living.map(u => Math.abs(u.x - origin.x) + u.stats.radius));
    const archers = enemy.filter(p => p.squad.kind === "archer").sort((a,b)=>gap(a,origin)-gap(b,origin)).slice(0,3);
    let best: Approach | undefined, score = Infinity;
    for (const archer of archers) {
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
          best = { enemy: archer.squad.id, side, path, offsets, bestGap: gap(origin, path[0]),
            lastProgress: time, revision: terrain.navigation.revision };
        }
      }
    }
    return best;
  }
}
