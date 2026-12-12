import type { Point } from "./domain";
import type { RegimentCommand } from "./regiment-formation";
import type { SquadPosition } from "./squad-tactics";
import type { BattleTerrain } from "./terrain";

interface Zone {
  target: number;
  joining: boolean;
}
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** A live war zone is sticky. A squad does not leave an active battle because
 * a neighbouring target changes its distance/crowding score. */
export class RegimentZones {
  private readonly zones = new Map<string, Zone>();
  private readonly members = new Map<string, { time: number; size: number; recentLoss: number }>();
  constructor(private readonly respectDeployment = false, private readonly favorNeeds = false) {}

  select(id: string, group: readonly SquadPosition[], candidates: readonly SquadPosition[],
    friends: readonly SquadPosition[], commands: ReadonlyMap<string, RegimentCommand>,
    terrain: BattleTerrain, cost: (enemy: SquadPosition) => number, time = 0): SquadPosition | undefined {
    if (this.favorNeeds) {
      const size = group.reduce((sum, p) => sum + p.living.length, 0);
      const sample = this.members.get(id);
      if (!sample || time - sample.time >= 1) this.members.set(id, { time, size, recentLoss: Math.max(0, (sample?.size ?? size) - size) });
    }
    const prior = this.zones.get(id);
    const retained = candidates.find(p => p.squad.id === prior?.target);
    if (retained) return retained;
    const own = group[0];
    const supportCost = (enemy: SquadPosition) => {
      const d = distance(own, enemy);
      if (!prior) {
        if (!this.respectDeployment) return cost(enemy);
        // Deployments face the opposing baseline. A nearby side should not
        // draw fresh infantry away from an equally reachable front sector.
        const forward = own.squad.team === 0 ? own.y - enemy.y : enemy.y - own.y;
        const lateral = Math.abs(own.x - enemy.x);
        return d + lateral * .65 + Math.max(0, -forward) * 2;
      }
      const line = friends.filter(ally => ally.squad.regimentId !== id &&
        commands.get(ally.squad.regimentId ?? "")?.targetSquad === enemy.squad.id &&
        distance(ally, enemy) < 105);
      const hp = (positions: readonly SquadPosition[]) =>
        positions.reduce((sum, p) => sum + p.living.reduce((n, u) => n + u.hp, 0), 0);
      const need = this.favorNeeds && line.length ? Math.min(12,
        9 * Math.max(0, 1 - hp(line) / Math.max(1, hp([enemy]))) +
        line.reduce((sum, ally) => sum + (this.members.get(ally.squad.regimentId ?? "")?.recentLoss ?? 0), 0)) : 0;
      return d + (line.length ? 0 : 45) - need;
    };
    const ordered = [...candidates].sort((a, b) => supportCost(a) - supportCost(b) || a.squad.id - b.squad.id);
    const target = !prior ? ordered[0] : ordered.find(enemy => {
      const radius = Math.max(...own.living.map(u => u.stats.radius));
      const end = terrain.slot({ x: (enemy.left + enemy.right) / 2, y: (enemy.top + enemy.bottom) / 2 }, radius);
      if (terrain.canMove(own, end, radius)) return true;
      return terrain.navigation.route(`support:${id}:${enemy.squad.id}`, own, end, radius,
        undefined, enemy.squad.id, true).length > 0;
    });
    if (target) this.zones.set(id, { target: target.squad.id, joining: !!prior });
    return target;
  }

  joining(id: string, group: readonly SquadPosition[], target: SquadPosition, terrain: BattleTerrain): boolean {
    const zone = this.zones.get(id);
    if (!zone?.joining) return false;
    if (group.some(p => p.living.some(u => target.living.some(v => distance(u, v) <= terrain.attackRange(u) + v.stats.radius &&
      terrain.canAttack(u, v, false))))) zone.joining = false;
    return zone.joining;
  }
}
