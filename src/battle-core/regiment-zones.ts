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
  constructor(private readonly respectDeployment = false) {}

  select(id: string, group: readonly SquadPosition[], candidates: readonly SquadPosition[],
    friends: readonly SquadPosition[], commands: ReadonlyMap<string, RegimentCommand>,
    terrain: BattleTerrain, cost: (enemy: SquadPosition) => number): SquadPosition | undefined {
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
      const established = friends.some(ally => ally.squad.regimentId !== id &&
        commands.get(ally.squad.regimentId ?? "")?.targetSquad === enemy.squad.id &&
        distance(ally, enemy) < 105);
      return d + (established ? 0 : 45);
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
