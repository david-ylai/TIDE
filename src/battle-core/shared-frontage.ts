import type { Point, Soldier } from "./domain";
import type { RegimentCommand } from "./regiment-formation";
import type { SquadPosition } from "./squad-tactics";
import type { BattleTerrain } from "./terrain";
import type { SpatialIndex } from "./spatial-index";
import { attackWindows, frontageDistance as distance, reachWindow } from "./frontage-windows";
import { pressureLegClear, scoutPressure } from "./frontage-pressure";

export interface SharedFrontageRules {
  readonly linkRadii: number;
  readonly reachRadii: number;
  readonly surplusFraction: number;
}

type Claim = { point: Point; radius: number; owner?: number };
type Leg = { unit: Soldier; point: Point; space: Point; sector: number; target?: number };
const center = (p: SquadPosition): Point => ({ x: (p.left + p.right) / 2, y: (p.top + p.bottom) / 2 });

function connected(from: SquadPosition, to: SquadPosition, terrain: BattleTerrain, radius: number, leash: number) {
  const gapX = Math.max(0, from.left - to.right, to.left - from.right);
  const gapY = Math.max(0, from.top - to.bottom, to.top - from.bottom);
  if (Math.hypot(gapX, gapY) > leash || distance(center(from), center(to)) > leash * 2.5) return false;
  if (!terrain.definition.obstacles.length) return true;
  // Require a lawful connection between the actual fronts, not just nearby
  // squad centers on opposite sides of a wall.
  const nearest = (a: SquadPosition, p: Point): Point => ({
    x: Math.max(a.left + radius, Math.min(a.right - radius, p.x)),
    y: Math.max(a.top + radius, Math.min(a.bottom - radius, p.y)),
  });
  return terrain.canMove(nearest(from, center(to)), nearest(to, center(from)), radius);
}

/** Supplies short approach legs to the existing frontage planner. It cannot
 * pick an army objective, transfer a soldier, or interrupt a lawful attack. */
export class SharedFrontage {
  private readonly recent = new Map<number, Leg[]>();
  private readonly refresh = new Map<number, number>();
  private revision = -1;

  constructor(private readonly rules: SharedFrontageRules, private readonly soft: number, private readonly continuous = false) {}

  offer(group: SquadPosition, allies: readonly SquadPosition[], bySquad: ReadonlyMap<number, SquadPosition>,
    commands: ReadonlyMap<string, RegimentCommand>, ready: ReadonlySet<number>,
    terrain: BattleTerrain, index: SpatialIndex, claims: Claim[], time: number,
    committed: ReadonlySet<number> = ready): readonly Leg[] {
    if (this.revision !== terrain.navigation.revision) {
      this.revision = terrain.navigation.revision;
      this.recent.clear();
      this.refresh.clear();
    }
    const id = group.squad.id;
    const command = commands.get(group.squad.regimentId!);
    const ownFoe = bySquad.get(command?.targetSquad ?? -1);
    if (!this.continuous && (!ownFoe || !group.living.some(u => ready.has(u.id)))) {
      this.recent.delete(id);
      return [];
    }
    const remaining = ownFoe?.living.length ?? 0;
    const budget = Math.min(Math.floor(group.living.length * this.rules.surplusFraction),
      Math.max(this.continuous ? 1 : 0, group.living.length - Math.ceil(remaining * 1.1) - 2));
    if (!budget) { this.recent.delete(id); return []; }
    const radius = group.living[0].stats.radius;
    const origin = center(group);
    const previous = this.recent.get(id) ?? [];
    const established = this.continuous ? new Set(previous.map(leg => leg.unit.id)) : undefined;
    const actors = group.living.filter(u => u.attackAt < 0 && !committed.has(u.id) &&
      (!established || established.has(u.id) || !u.moving || Math.hypot(u.x - u.prevX, u.y - u.prevY) <= .12) &&
      !index.nearby(u.x, u.y, radius * 3.6, u.team === 0 ? 1 : 0)
        .some(v => v.hp > 0 && (this.continuous || v.squad === ownFoe?.squad.id) &&
          distance(u, v) < radius * 3.6 && terrain.canAttack(u, v, false)));
    if (!actors.length) return [];
    const threats = new Map<number, SquadPosition>();
    for (const ally of allies) {
      if (ally === group || !this.continuous && !ally.living.some(u => ready.has(u.id)) ||
          !connected(group, ally, terrain, radius, radius * this.rules.linkRadii)) continue;
      if (this.continuous) {
        for (const u of ally.living) {
          const reach = Math.max(terrain.attackRange(u), radius * 8);
          for (const v of index.nearby(u.x, u.y, reach, u.team === 0 ? 1 : 0)) {
            if (v.hp <= 0 || v.squad === ownFoe?.squad.id || threats.has(v.squad) ||
              distance(u, v) > reach || !terrain.canAttack(u, v, false)) continue;
            const neighbor = bySquad.get(v.squad);
            if (neighbor) threats.set(v.squad, neighbor);
          }
        }
        continue;
      }
      const enemy = bySquad.get(commands.get(ally.squad.regimentId!)?.targetSquad ?? -1);
      if (!enemy || enemy === ownFoe) continue;
      // A neighbouring deployment is not a live front until bodies can
      // actually reach one another there.
      if (!ally.living.some(u => ready.has(u.id) && enemy.living.some(v =>
        distance(u, v) <= terrain.attackRange(u) + v.stats.radius && terrain.canAttack(u, v, false)))) continue;
      threats.set(enemy.squad.id, enemy);
    }
    if (!threats.size) { this.recent.delete(id); return []; }
    const reach = radius * this.rules.reachRadii;
    const accepts = (point: Point) => distance(point, origin) <= reach;
    const free = (point: Point, u: Soldier) => !claims.some(c => (!this.continuous || c.owner !== u.id) &&
      distance(c.point, point) < (c.radius + terrain.friendlyRadius(u)) * this.soft);
    const record = (legs: Leg[], leg: Leg) => {
      legs.push(leg);
      claims.push({ point: leg.point, radius: terrain.friendlyRadius(leg.unit), owner: leg.unit.id },
        { point: leg.space, radius: terrain.friendlyRadius(leg.unit), owner: leg.unit.id });
    };
    const legs: Leg[] = [];
    for (const prev of previous) {
      if (legs.length >= budget) break;
      if (!actors.includes(prev.unit) || !threats.has(prev.sector) || !accepts(prev.space) ||
          this.continuous && prev.target !== undefined && !threats.get(prev.sector)?.living.some(v => v.id === prev.target) ||
          distance(prev.unit, prev.point) <= radius * .34 || !free(prev.space, prev.unit) ||
          !pressureLegClear(prev.unit, prev.unit, prev.point, terrain, index, this.soft)) continue;
      record(legs, prev);
    }
    if (time < (this.refresh.get(id) ?? 0) || legs.length >= budget) return legs;
    this.refresh.set(id, time + .22);
    const groups = [...threats.values()].sort((a, b) => distance(origin, center(a)) - distance(origin, center(b)) ||
      a.squad.id - b.squad.id);
    for (const enemy of groups) {
      if (legs.length >= budget) break;
      const midpoint = center(enemy), d = distance(origin, midpoint) || 1;
      const forward = { x: (midpoint.x - origin.x) / d, y: (midpoint.y - origin.y) / d };
      const side = { x: -forward.y, y: forward.x };
      const near = enemy.living.filter(u => accepts(u));
      if (!near.length) continue;
      const range = Math.max(...actors.map(u => terrain.attackRange(u)));
      const windows = attackWindows(radius, range, near, forward, accepts, terrain, index, this.soft, true,
        terrain.friendlyRadius(group.living[0]));
      const eligible = actors.filter(u => !legs.some(leg => leg.unit === u))
        .sort((a, b) => distance(a, midpoint) - distance(b, midpoint) || a.id - b.id);
      for (const u of eligible) {
        if (legs.length >= budget) break;
        const local = near.filter(v => distance(u, v) <= reach * .78);
        if (!local.length) continue;
        const used = this.continuous ? claims.filter(c => c.owner !== u.id) : claims;
        const leg = reachWindow(u, windows, used, terrain, index, accepts, this.soft, undefined, true, reach * .62) ??
          scoutPressure(u, local, forward, side, accepts, used, terrain, index, this.soft);
        if (leg) record(legs, { unit: u, point: leg.advance, space: leg.space, sector: enemy.squad.id, target: leg.target });
      }
    }
    this.recent.set(id, legs);
    return legs;
  }
}
