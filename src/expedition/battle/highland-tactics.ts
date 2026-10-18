import type { Point, Soldier } from "../model";
import type { SquadPosition } from "./squad-tactics";
import type { BattleTerrain } from "./terrain";
import type { SpatialIndex } from "./spatial-index";
import type { SoldierStore } from "./soldier-store";
import { expeditionBalance as B } from "../data/balance";
import { meleeApproach } from "./local-targeting";

export interface AssaultRoute {
  points: Point[];
  target: number;
}
export function planHighlandRoutes(
  positions: readonly SquadPosition[],
  terrain: BattleTerrain,
): Map<number, AssaultRoute> {
  const result = new Map<number, AssaultRoute>();
  if (!terrain.highland) return result;
  const groups = new Map<string, SquadPosition[]>();
  for (const p of positions) {
    if (p.living.every((u) => u.garrison)) continue;
    const key = `${p.squad.team}:${p.squad.regimentId ?? p.squad.id}`;
    const list = groups.get(key) ?? [];
    list.push(p);
    groups.set(key, list);
  }
  const claims = new Map<number, number>();
  for (const [key, group] of groups) {
    const units = group.flatMap((p) => p.living.filter((u) => !u.garrison));
    if (!units.length) continue;
    const x = units.reduce((n, u) => n + u.x, 0) / units.length,
      y = units.reduce((n, u) => n + u.y, 0) / units.length;
    const candidates = positions.filter(
      (p) => p.squad.team !== group[0].squad.team,
    );
    if (!candidates.length) continue;
    const enemy = candidates.reduce((best, p) => {
      const cost = (q: SquadPosition) =>
        Math.hypot(q.x - x, q.y - y) + (claims.get(q.squad.id) ?? 0) * 40;
      return cost(p) < cost(best) ? p : best;
    });
    claims.set(enemy.squad.id, (claims.get(enemy.squad.id) ?? 0) + 1);
    let target = enemy.living[0];
    let destination: Point = { x: target.x, y: target.y };
    if (
      group[0].squad.kind === "archer" &&
      enemy.living.some((u) => u.garrison)
    ) {
      const ramp = terrain.highland.ramps.reduce((best, r) =>
        Math.hypot(r.entry.x - x, r.entry.y - y) <
        Math.hypot(best.entry.x - x, best.entry.y - y)
          ? r
          : best,
      );
      destination = { x: ramp.exit.x, y: terrain.highland.platform.y - 2 };
      target = enemy.living.reduce((best, u) => (u.y < best.y ? u : best));
      const screens = positions.filter(
        (p) =>
          p.squad.team === group[0].squad.team && p.squad.kind !== "archer",
      );
      const secured =
        screens.length === 0 ||
        screens.some((p) => p.living.some((u) => terrain.elevation(u) >= 0.95));
      if (
        secured &&
        (Math.hypot(target.x - destination.x, target.y - destination.y) >
          terrain.attackRange({ ...units[0], ...destination }) +
            target.stats.radius ||
          !terrain.canAttack(destination, target, true))
      ) {
        destination = {
          x: Math.max(
            terrain.highland.platform.x + 24,
            Math.min(
              terrain.highland.platform.x +
                terrain.highland.platform.width -
                24,
              target.x,
            ),
          ),
          y: Math.max(
            terrain.highland.platform.y + 24,
            target.y -
              terrain.attackRange({
                ...units[0],
                ...terrain.highland.platform,
              }) *
                0.82,
          ),
        };
      }
    }
    // A nearby soldier below a cliff can be farther away by road than a soldier
    // already on the platform. Keep an entrance/exit in the shared tail route.
    const destinationAbove = terrain.elevation(destination) >= 0.95;
    const opposite = units.filter(
      (u) => terrain.elevation(u) >= 0.95 !== destinationAbove,
    );
    const tails = opposite.length ? opposite : units;
    const from = tails.reduce((best, u) =>
      Math.hypot(u.x - destination.x, u.y - destination.y) >
      Math.hypot(best.x - destination.x, best.y - destination.y)
        ? u
        : best,
    );
    const points = terrain.navigation.route(
      `${key}:${enemy.squad.id}`,
      from,
      destination,
      16,
    );
    for (const p of group)
      result.set(p.squad.id, { points, target: target.id });
  }
  return result;
}

/** Terrain-specific goals use the ordinary movement, spatial queries and combat system. */
export function highlandIntent(
  unit: Soldier,
  route: AssaultRoute | undefined,
  terrain: BattleTerrain,
  index: SpatialIndex,
  store: SoldierStore,
  heroAnchor: Point,
): { destination?: Point; engaging?: boolean } {
  if (unit.attackAt >= 0) {
    if ((store.get(unit.attackTarget)?.hp ?? 0) > 0) return {};
    unit.attackAt = -1;
    unit.attackTarget = -1;
  }
  const range = terrain.attackRange(unit);
  const nearby = index.nearby(
    unit.x,
    unit.y,
    unit.kind === "archer" ? range + B.steeringQueryPadding : B.localEngage,
    unit.team === 0 ? 1 : 0,
  );
  let target: Soldier | undefined,
    distance = Infinity;
  for (const candidate of nearby) {
    if (
      candidate.hp <= 0 ||
      !terrain.canAttack(unit, candidate, unit.kind === "archer")
    )
      continue;
    const d = Math.hypot(candidate.x - unit.x, candidate.y - unit.y);
    if (
      d < distance &&
      (unit.kind === "archer"
        ? d <= range + candidate.stats.radius
        : terrain.canMove(
            unit,
            meleeApproach(unit, candidate, range),
            unit.stats.radius,
          ))
    ) {
      target = candidate;
      distance = d;
    }
  }
  index.changeTarget(unit, target?.id ?? -1);
  if (target && distance <= range + target.stats.radius) {
    unit.facing = Math.atan2(target.x - unit.x, unit.y - target.y);
    if (unit.kind === "archer" && distance < 40) {
      const d = distance || 1,
        p = {
          x: unit.x + ((unit.x - target.x) / d) * 20,
          y: unit.y + ((unit.y - target.y) / d) * 20,
        };
      const inside =
        !unit.garrison || terrain.elevation(p) === terrain.highland!.height;
      if (inside && terrain.canMove(unit, p, unit.stats.radius)) {
        unit.movementIntent = "repositioning";
        return { destination: p };
      }
    }
    unit.stuck = undefined;
    return {};
  }
  if (unit.garrison) {
    if (
      Math.hypot(unit.x - unit.garrison.home.x, unit.y - unit.garrison.home.y) >
      12
    ) {
      unit.movementIntent = "repositioning";
      return { destination: unit.garrison.home };
    }
    return {};
  }
  if (target && unit.kind !== "archer") {
    unit.movementIntent = "engaging";
    return { destination: meleeApproach(unit, target, range), engaging: true };
  }
  if (unit.hero) {
    unit.movementIntent = "marching";
    return {
      destination: terrain.waypoint(unit, heroAnchor, unit.stats.radius),
    };
  }
  if (route?.points.length) {
    const goal = terrain.navigation.waypoint(
      unit,
      route.points,
      unit.stats.radius,
    );
    unit.movementIntent = "repositioning";
    return { destination: goal, engaging: true };
  }
  return {};
}
