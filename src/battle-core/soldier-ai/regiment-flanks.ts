import { aiTiming } from "./ai-config";
import { segmentDistance } from "../contact-space";
import type { Point, Soldier } from "../domain";
import type { RegimentCommand } from "../regiment-formation";
import type { SquadPosition } from "../squad-tactics";
import type { BattleTerrain } from "../terrain";
import type { BattleRules } from "../rules";
import { behaviorOf, type MeleeStyleId } from "../melee-behavior";

export interface RegimentFlank {
  readonly side: -1 | 1;
  readonly phase: "march" | "contact";
  readonly forward: Point;
  readonly offsets: ReadonlyMap<number, Point>;
  readonly center: Point;
  readonly slotLead?: number;
  readonly impactLine?: true;
  readonly mountedApproach?: true;
  readonly braking?: true;
}

interface Plan {
  lead: string;
  target: string;
  side: -1 | 1;
  path: Point[];
  closing?: boolean;
  offsets: ReadonlyMap<number, Point>;
  phase: RegimentFlank["phase"];
}
type Group = { key: string; team: 0 | 1; units: Soldier[]; kind: Soldier["kind"]; meleeStyle?: MeleeStyleId;
  target: number | undefined; center: Point };
const dot = (a: Point, b: Point) => a.x * b.x + a.y * b.y;
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const axis = (from: Point, to: Point): Point => {
  const d = distance(from, to) || 1;
  return { x: (to.x - from.x) / d, y: (to.y - from.y) / d };
};
const mean = (units: readonly Soldier[]): Point => units.reduce((p, u) =>
  ({ x: p.x + u.x / units.length, y: p.y + u.y / units.length }), { x: 0, y: 0 });
const shift = (f: Point, l: Point, depth: number, lateral: number): Point =>
  ({ x: f.x * depth + l.x * lateral, y: f.y * depth + l.y * lateral });
const inContact = (group: Group, enemy: Group, terrain: BattleTerrain) =>
  group.units.filter(u => enemy.units.some(v => distance(u, v) <= terrain.attackRange(u) + v.stats.radius &&
    terrain.canAttack(u, v, false))).length;

function routeFit(group: Group, path: readonly Point[], blockers: readonly Soldier[], terrain: BattleTerrain): boolean {
  let from = group.center;
  const clearance = terrain.localBodyClearance;
  for (const to of path) {
    for (const u of group.units) {
      const dx = u.x - group.center.x, dy = u.y - group.center.y;
      const a = { x: from.x + dx, y: from.y + dy }, b = { x: to.x + dx, y: to.y + dy };
      if (!terrain.canMove(a, b, u.stats.radius)) return false;
      for (const v of blockers) {
        const r = u.team === v.team
          ? (terrain.friendlyRadius(u) + terrain.friendlyRadius(v)) * (clearance?.friendly ?? .92)
          : (u.stats.radius + v.stats.radius) * (clearance?.enemy ?? 1);
        if (segmentDistance(a, b, v) + .05 < Math.min(r, distance(a, v))) return false;
      }
    }
    from = to;
  }
  return true;
}

/** Override destinations only for unengaged infantry reserves with a verified
 * whole-body route. Individual positions remain owned by march and collision. */
export class RegimentFlanks {
  private readonly plans = new Map<string, Plan>();
  private readonly leads = new Map<string, string>();
  private readonly rearProbes = new Map<string, { enemy: string; expires: number }>();
  private nextPlanAt = 0;
  private revision = -1;

  constructor(private readonly continuous = false, readonly meleeBehaviors?: BattleRules["meleeBehaviors"]) {}

  update(positions: readonly SquadPosition[], commands: ReadonlyMap<string, RegimentCommand>,
    terrain: BattleTerrain, time: number, adaptive = false): void {
    if (terrain.highland) return;
    const groups = new Map<string, Group>();
    const bySquad = new Map<number, Group>();
    for (const p of positions) {
      if(p.squad.holdArea) continue;
      const key = p.squad.regimentId, cmd = key && commands.get(key);
      if (!key || !cmd) continue;
      cmd.flankManeuver = undefined;
      let g = groups.get(key);
      if (!g) {
        g = { key, team: p.squad.team, units: [], kind: p.squad.kind, meleeStyle: p.squad.meleeStyle,
          target: cmd.targetSquad, center: p };
        groups.set(key, g);
      }
      g.units.push(...p.living);
      bySquad.set(p.squad.id, g);
    }
    for (const group of groups.values()) group.center = mean(group.units);
    const targetOf = (g: Group) => g.target !== undefined ? bySquad.get(g.target) : undefined;
    const changed = this.revision !== terrain.navigation.revision;
    this.revision = terrain.navigation.revision;
    for (const [key, plan] of this.plans) {
      const group = groups.get(key), enemy = groups.get(plan.target);
      if (adaptive && group && enemy && plan.phase === "march") {
        const lead = groups.get(plan.lead);
        const cmd = commands.get(key)!;
        // Stop stale overrides. Keep an almost completed approach or a route
        // around terrain when the normal advance has no clear shortcut.
        if (targetOf(group) !== enemy ||
            ((!lead || targetOf(lead) !== enemy) && !plan.closing &&
             (plan.path.length > 1 || distance(group.center, plan.path[0]) > cmd.contactRadius) &&
             !inContact(group, enemy, terrain) && !cmd.waiting &&
             this.canReinforce(group, plan, cmd.destination, terrain))) {
          this.plans.delete(key);
          continue;
        }
      }
      if (!group || !enemy || this.continuous && (
        plan.phase === "contact" && targetOf(group) !== enemy && !inContact(group, enemy, terrain) ||
        plan.phase === "march" && changed && !routeFit(group, plan.path, [], terrain)
      )) this.plans.delete(key);
    }
    if (time >= this.nextPlanAt) {
      this.nextPlanAt = time + aiTiming.flankRefresh;
      const fronts = new Map<string, Group[]>();
      for (const group of groups.values()) {
        const target = targetOf(group);
        if (group.kind !== "infantry" && !behaviorOf(this, group)?.supportFromRear || !target ||
            group.units.every(u => u.garrison) ||
            terrain.passages?.squads.has(group.units[0].squad)) continue;
        const followers = fronts.get(target.key) ?? [];
        followers.push(group);
        fronts.set(target.key, followers);
      }
      for (const [targetKey, allies] of fronts) {
        if (allies.length < 2) continue;
        const enemy = groups.get(targetKey)!;
        const eligible = allies.filter(g => !this.plans.has(g.key));
        const lead = eligible.find(g => g.key === this.leads.get(targetKey)) ??
          eligible.sort((a, b) => distance(a.center, enemy.center) - distance(b.center, enemy.center))[0];
        if (!lead) continue;
        this.leads.set(targetKey, lead.key);
        if (inContact(lead, enemy, terrain) < Math.min(lead.units.length, 3)) continue;
        const forward = axis(lead.center, enemy.center);
        const lateral = { x: -forward.y, y: forward.x };
        for (const group of eligible) {
          const style = behaviorOf(this, group);
          if (group === lead || style?.flankFormation === false || inContact(group, enemy, terrain) > 0) continue;
          if (style?.supportFromRear && lead.units.some(ally => ally.meleeStyle === "shield" &&
              group.units.some(u => distance(u, ally) < terrain.attackRange(u) + ally.stats.radius))) {
            const prior = this.rearProbes.get(group.key);
            const probe = prior?.enemy === enemy.key ? prior :
              { enemy: enemy.key, expires: time + (style.rearProbeSeconds ?? 0) };
            this.rearProbes.set(group.key, probe);
            if (time < probe.expires) continue;
          }
          if (style?.supportFromRear && lead.units.some(ally => {
            if (ally.meleeStyle !== "shield") return false;
            const pike = group.units[0], behind = pike.stats.radius + ally.stats.radius + .6;
            const pocket = { x: ally.x - forward.x * behind, y: ally.y - forward.y * behind };
            const reach = terrain.attackRange(pike);
            return group.units.some(u => distance(u, pocket) < reach && terrain.canMove(u, pocket, u.stats.radius)) &&
              enemy.units.some(v => distance(pocket, v) <= reach + v.stats.radius && terrain.canAttack(pocket, v, false));
          })) continue;
          const occupied = [...this.plans.values()].filter(p => p.target === enemy.key).map(p => p.side);
          const choice = this.choose(group, lead, enemy, forward, lateral, occupied, terrain,
            commands.get(group.key)?.joiningZone);
          if (choice) this.plans.set(group.key, choice);
        }
      }
    }
    for (const [key, plan] of this.plans) {
      const group = groups.get(key)!, enemy = groups.get(plan.target)!, cmd = commands.get(key)!;
      if (terrain.passages?.squads.has(group.units[0].squad)) continue;
      if (plan.phase === "march") {
        const radius = group.units[0].stats.radius;
        if (plan.path.length > 1 && distance(group.center, plan.path[0]) < radius * 1.7) plan.path.shift();
        const landed = plan.path.length === 1 && distance(group.center, plan.path[0]) < radius * 3.5;
        if (inContact(group, enemy, terrain) > 0) {
          plan.phase = "contact";
        } else if (landed || plan.closing) {
          // The last leg is an approach from outside the contact face, not a
          // rally point. Follow the nearest live enemy until weapons can reach.
          const foe = enemy.units.reduce((a, b) => distance(a, group.center) <= distance(b, group.center) ? a : b);
          plan.path[0] = { x: foe.x, y: foe.y };
          plan.closing = true;
        }
        if (plan.phase === "march") {
          cmd.destination = plan.path[0];
          cmd.heading = Math.atan2(cmd.destination.x - group.center.x, group.center.y - cmd.destination.y);
          cmd.waiting = false;
        }
      }
      cmd.flankManeuver = { side: plan.side, phase: plan.phase, forward: axis(group.center, enemy.center),
        offsets: plan.offsets, center: group.center };
    }
  }

  private canReinforce(group: Group, plan: Plan, goal: Point, terrain: BattleTerrain) {
    let remaining = 0, from = group.center;
    for (const point of plan.path) {
      remaining += distance(from, point);
      from = point;
    }
    const radius = Math.max(...group.units.map(u => u.stats.radius));
    return remaining > distance(group.center, goal) + radius * 2 &&
      routeFit(group, [goal], [], terrain);
  }

  private choose(group: Group, lead: Group, enemy: Group, f: Point, l: Point,
    occupied: readonly number[], terrain: BattleTerrain, joining = false): Plan | undefined {
    const origin = group.center, originL = dot(origin, l), originF = dot(origin, f);
    const radius = Math.max(...group.units.map(u => u.stats.radius));
    const ownHalf = Math.max(...group.units.map(u => Math.abs(dot(u, l) - originL) + u.stats.radius));
    const ownNose = Math.max(...group.units.map(u => dot(u, f) - originF + u.stats.radius));
    const leadRear = Math.min(...lead.units.map(u => dot(u, f) - u.stats.radius));
    const depth = dot(enemy.center, f);
    const blockers = [...lead.units, ...enemy.units];
    let best: { score: number; plan: Plan } | undefined;
    for (const sign of [-1, 1] as const) {
      const enemyEdge = Math.max(...enemy.units.map(u => sign * dot(u, l) + u.stats.radius));
      const leadEdge = Math.max(...lead.units.map(u => sign * dot(u, l) + u.stats.radius));
      const outside = sign * (Math.max(enemyEdge, leadEdge) + ownHalf + radius * .85);
      const landing = shift(f, l, depth, outside);
      const viaDepth = Math.max(originF, Math.min(originF + radius * 6, leadRear - ownNose - radius));
      const paths = [[landing], [shift(f, l, viaDepth, outside), landing]];
      for (const path of paths) {
        const length = distance(origin, path[0]) + (path.length > 1 ? distance(path[0], landing) : 0);
        // A cleared formation should reinforce the nearby front, not march
        // all the way around its new opponent for a nominally free shoulder.
        if (joining && length > distance(origin, enemy.center) * 1.32 + radius * 3) continue;
        if (!routeFit(group, path, blockers, terrain)) continue;
        const score = length + occupied.filter(side => side === sign).length * radius * 40;
        if (!best || score < best.score) best = { score, plan: { lead: lead.key, target: enemy.key, side: sign, path, phase: "march",
          offsets: new Map(group.units.map(u => [u.id, { x: u.x - origin.x, y: u.y - origin.y }])) } };
      }
    }
    return best?.plan;
  }
}
