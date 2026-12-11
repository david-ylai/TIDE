import type { Point, Soldier } from "./domain";
import type { SquadPosition } from "./squad-tactics";
import type { BattleTerrain } from "./terrain";

const dot = (a: Point, b: Point) => a.x * b.x + a.y * b.y;
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

export interface ContactFront {
  unitGroup: SquadPosition;
  enemy: SquadPosition;
  forward: Point;
  side: Point;
  center: number;
  depth: number;
  pitch: number;
  halfWidth: number;
}

function world({ side, forward }: ContactFront, lane: number, depth: number): Point {
  return { x: side.x * lane + forward.x * depth, y: side.y * lane + forward.y * depth };
}

function marker(front: ContactFront, unit: Soldier, anchor: Point): Point {
  return { x: anchor.x + front.side.x * unit.slotX - front.forward.x * Math.abs(unit.slotY),
    y: anchor.y + front.side.y * unit.slotX - front.forward.y * Math.abs(unit.slotY) };
}

interface Maneuver {
  readonly front: ContactFront;
  readonly lane: number;
  readonly width: number;
  readonly side: number;
  readonly waypoints: readonly Point[];
  step: number;
}

/** One occupied lane and one shared route per formation, never one route per soldier. */
export class ContactManeuvers {
  private readonly plans = new Map<number, Maneuver>();
  private readonly initialDepth = new Map<number, number>();
  station(id: number) { return this.plans.get(id); }

  update(fronts: readonly ContactFront[], groups: readonly SquadPosition[], terrain: BattleTerrain,
    excluded: ReadonlySet<number>, present: ReadonlyMap<number, SquadPosition>) {
    const assembling = new Map<number, { front: ContactFront; plan?: Maneuver }>();
    for (const { squad, y } of groups) if (!this.initialDepth.has(squad.id))
      this.initialDepth.set(squad.id, y * (squad.team === 0 ? 1 : -1));
    for (const [id, plan] of this.plans) {
      const group = present.get(id);
      if (!group || !present.has(plan.front.enemy.squad.id) || excluded.has(id)) {
        this.plans.delete(id);
        continue;
      }
      const goal = plan.waypoints[plan.step];
      if (!goal) continue;
      if (!group.living.every(u => terrain.isFree(marker(plan.front, u, goal), u.stats.radius))) {
        this.plans.delete(id);
        continue;
      }
      const assembled = group.living.filter(u => distance(u, marker(plan.front, u, goal)) <= u.stats.radius * 2).length;
      const frontRank = group.living.filter(u => Math.abs(u.slotY) < plan.front.pitch * .5);
      // Finishing the approach cannot require the leading rank to march through
      // an enemy occupying the destination. The rest of the formation then joins its line.
      const contact = plan.step === 1 && present.get(plan.front.enemy.squad.id)?.living.some(enemy =>
        frontRank.filter(u => distance(u, enemy) <= terrain.attackRange(u) + enemy.stats.radius &&
          terrain.canAttack(u, enemy, false)).length >= Math.max(1, Math.ceil(frontRank.length * .35)));
      if ((assembled >= Math.ceil(group.living.length * .8) || contact) && distance(group, goal) <= plan.front.pitch * 1.4) plan.step++;
      if (plan.waypoints[plan.step]) assembling.set(id, { front: plan.front, plan });
    }
    for (const front of fronts) {
      const lead = front.unitGroup;
      if (assembling.has(lead.squad.id) || excluded.has(lead.squad.id)) continue;
      const candidates = groups.filter(p => p.squad.team === lead.squad.team && p.squad.kind === lead.squad.kind &&
        p.squad.id !== lead.squad.id && !this.plans.has(p.squad.id) && !assembling.has(p.squad.id) && !excluded.has(p.squad.id) &&
        this.initialDepth.get(p.squad.id)! > this.initialDepth.get(lead.squad.id)! + front.pitch &&
        dot(lead, front.forward) - dot(p, front.forward) > front.pitch * 1.5 &&
        dot(lead, front.forward) - dot(p, front.forward) < front.pitch * 15 &&
        Math.abs(dot(p, front.side) - front.center) < front.halfWidth + front.pitch);
      for (const group of candidates.sort((a, b) => distance(a, lead) - distance(b, lead) || a.squad.id - b.squad.id)) {
        const plan = this.choose(group, front, fronts, terrain);
        if (plan) this.plans.set(group.squad.id, plan);
        assembling.set(group.squad.id, { front, plan });
      }
    }
    return assembling;
  }

  destination(unit: Soldier, plan?: Maneuver): Point {
    const goal = plan?.waypoints[plan.step];
    return plan && goal ? marker(plan.front, unit, goal) : { x: unit.x, y: unit.y };
  }

  private choose(group: SquadPosition, front: ContactFront, fronts: readonly ContactFront[], terrain: BattleTerrain) {
    const width = Math.max(...group.living.map(u => Math.abs(u.slotX) + u.stats.radius));
    const gap = front.pitch * .75;
    const start = dot(group, front.forward);
    const preferred = dot(group, front.side) < front.center ? -1 : 1;
    for (const side of [preferred, -preferred]) {
      const lane = front.center + side * (front.halfWidth + width + gap);
      if (fronts.some(f => f.unitGroup.squad.team === group.squad.team && f.unitGroup.squad.id !== group.squad.id &&
          Math.abs(dot(f.unitGroup, front.side) - lane) < f.halfWidth + width + gap * .5) ||
          [...this.plans.values()].some(p => p.front.unitGroup.squad.team === group.squad.team &&
            Math.abs(dot(p.front.side, front.side)) > .9 && Math.abs(dot(world(p.front, p.lane, p.front.depth), front.side) - lane) < p.width + width))
        continue;
      const lateral = world(front, lane, start);
      const contact = world(front, lane, front.depth);
      const clear = group.living.every(u => {
        const a = marker(front, u, lateral), b = marker(front, u, contact);
        return terrain.canMove(u, a, u.stats.radius) && terrain.canMove(a, b, u.stats.radius);
      });
      if (!clear) continue;
      const possible = group.living.filter(u => Math.abs(u.slotY) <= front.pitch)
        .some(u => {
          const point = marker(front, u, contact);
          return front.enemy.living.some(enemy =>
            Math.abs(dot(enemy, front.side) - dot(point, front.side)) <= terrain.attackRange(u) + enemy.stats.radius &&
            terrain.canAttack(point, enemy, false));
        });
      if (possible) return { front, lane, width, side, waypoints: [lateral, contact], step: 0 };
    }
    return undefined;
  }
}
