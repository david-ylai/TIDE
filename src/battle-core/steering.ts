import type { Point, Soldier } from "./domain";
import type { SpatialIndex } from "./spatial-index";
import type { BattleTerrain } from "./terrain";
import type { BattleRules } from "./rules";

export function createSteering(
  rules: BattleRules,
) {
  const { balance: B } = rules;

  function steerAroundAllies(
    unit: Soldier,
    destination: Point,
    index: SpatialIndex,
    terrain: BattleTerrain,
    time = 0,
    allowDetour = true,
    avoid?: Point,
  ): Point {
    const approachesThreat = (x: number, y: number) =>
      avoid &&
      (x - unit.x) * (avoid.x - unit.x) + (y - unit.y) * (avoid.y - unit.y) > 0;
    if (
      unit.avoidance &&
      approachesThreat(unit.avoidance.destination.x, unit.avoidance.destination.y)
    )
      unit.avoidance = undefined;
    if (unit.avoidance && time < unit.avoidance.until) {
      if (unit.avoidance.hold) return unit;
      if (
        Math.hypot(
          unit.x - unit.avoidance.destination.x,
          unit.y - unit.avoidance.destination.y,
        ) <= B.steeringArrival &&
        unit.avoidance.next
      ) {
        unit.avoidance.destination = unit.avoidance.next;
        unit.avoidance.next = undefined;
      }
      if (
        Math.hypot(
          unit.x - unit.avoidance.destination.x,
          unit.y - unit.avoidance.destination.y,
        ) > B.steeringArrival
      )
        return unit.avoidance.destination;
    }
    unit.avoidance = undefined;
    const dx = destination.x - unit.x,
      dy = destination.y - unit.y;
    const distance = Math.hypot(dx, dy);
    if (distance < B.arrivalEpsilon) return destination;
    if (!allowDetour && distance <= B.slotResume) return destination;
    // A long lookahead can seal a packed queue even when its next physical step is free.
    // Exhausted recovery checks one normal tick, still respecting body clearance and collisions.
    // Expanded fields need this on open ground too; retain archived small-world steering.
    const recovering =
      (terrain.definition.obstacles.length > 0 ||
        terrain.world.width > B.width ||
        terrain.world.height > B.height) &&
      (unit.stuck?.attempts ?? 0) >= B.stuckMaxAttempts;
    const length = Math.min(
      distance,
      recovering ? unit.stats.speed / B.hz : B.steeringLookahead,
    );
    const nx = dx / distance,
      ny = dy / distance;
    const nearby = index
      .nearby(
        unit.x,
        unit.y,
        B.steeringLookahead + B.steeringQueryPadding,
        unit.team,
      )
      .filter((u) => u.id !== unit.id && u.hp > 0);
    const clearance = (vx: number, vy: number): number => {
      if (approachesThreat(unit.x + vx, unit.y + vy)) return -1;
      for (const ally of nearby) {
        const ax = ally.x - unit.x,
          ay = ally.y - unit.y;
        const along = ax * vx + ay * vy;
        const radius =
          (terrain.friendlyRadius(unit) + terrain.friendlyRadius(ally)) * B.softCollision +
          B.steeringClearance;
        if (
          along <= 0 ||
          along > length + (recovering ? radius : terrain.friendlyRadius(ally))
        )
          continue;
        // Follow compatible traffic instead of dodging a rank moving at the same pace.
        if (
          ally.moving &&
          ax * ax + ay * ay > radius * radius &&
          unit.stats.speed <= ally.stats.speed * B.steeringFlowSpeedRatio &&
          Math.sin(ally.heading) * vx - Math.cos(ally.heading) * vy >
            B.steeringFlowDot
        )
          continue;
        const ox = ax - vx * Math.min(length, along),
          oy = ay - vy * Math.min(length, along);
        if (ox * ox + oy * oy < radius * radius) return -1;
      }
      return 1;
    };
    if (clearance(nx, ny) >= 0) return destination;
    // A stable side preference prevents alternating left/right jitter in a packed rear rank.
    const counterflow = terrain.traversal && nearby.some(ally =>
      ally.squad !== unit.squad &&
      (ally.x - unit.x) * nx + (ally.y - unit.y) * ny > 0 &&
      Math.sin(ally.heading) * nx - Math.cos(ally.heading) * ny < -0.5,
    );
    // Use the same relative passing side for oncoming formations; slot parity
    // alone directs opposing files into one another.
    const side = counterflow ? -1 : unit.slotX < 0 ? -1 : unit.slotX > 0 ? 1 : unit.id % 2 ? 1 : -1;
    const blockedRank = nearby.filter((ally) => {
      const along = (ally.x - unit.x) * nx + (ally.y - unit.y) * ny;
      return along > 0 && along < length + terrain.friendlyRadius(ally);
    });
    if ((allowDetour || counterflow) && blockedRank.length > 1) {
      // Commit to the corner of an occupied rank before turning forward again.
      // Greedy per-frame angle changes otherwise oscillate beneath a wide friendly wall.
      for (const sign of [side, -side]) {
        const px = -ny * sign,
          py = nx * sign;
        if (clearance(px, py) < 0) continue;
        const lateral = Math.min(
          B.steeringDetourCap,
          Math.max(
            ...blockedRank.map(
              (ally) =>
                (ally.x - unit.x) * px +
                (ally.y - unit.y) * py +
                terrain.friendlyRadius(ally),
            ),
          ) +
            terrain.friendlyRadius(unit) +
            B.steeringClearance,
        );
        const forward = Math.min(
          B.steeringDetourCap,
          Math.max(
            ...blockedRank.map(
              (ally) =>
                (ally.x - unit.x) * nx +
                (ally.y - unit.y) * ny +
                terrain.friendlyRadius(ally),
            ),
          ) +
            terrain.friendlyRadius(unit) +
            B.steeringClearance,
        );
        const corner = { x: unit.x + px * lateral, y: unit.y + py * lateral };
        const next = { x: corner.x + nx * forward, y: corner.y + ny * forward };
        if (
          [corner, next].some(
            (p) =>
              p.x < unit.stats.radius + 10 ||
              p.x > terrain.world.width - unit.stats.radius - 10 ||
              p.y < unit.stats.radius + 10 ||
              p.y > terrain.world.height - unit.stats.radius - 10,
          )
        )
          continue;
        if (terrain.traversal?.sweptTerrain &&
            (!terrain.canMove(unit, corner, unit.stats.radius) || !terrain.canMove(corner, next, unit.stats.radius)))
          continue;
        const firstLeg = terrain.waypoint(unit, corner, unit.stats.radius),
          secondLeg = terrain.waypoint(corner, next, unit.stats.radius);
        if (
          Math.hypot(firstLeg.x - corner.x, firstLeg.y - corner.y) >
            B.arrivalEpsilon ||
          Math.hypot(secondLeg.x - next.x, secondLeg.y - next.y) >
            B.arrivalEpsilon
        )
          continue;
        unit.avoidance = {
          destination: corner,
          next,
          until: time + B.steeringMaxHold,
        };
        return corner;
      }
    }
    let best = unit as Point,
      bestScore = -Infinity;
    for (const angle of B.steeringAngles)
      for (const sign of [side, -side]) {
        const theta = angle * sign;
        const vx = nx * Math.cos(theta) - ny * Math.sin(theta);
        const vy = nx * Math.sin(theta) + ny * Math.cos(theta);
        const point = { x: unit.x + vx * length, y: unit.y + vy * length };
        if (
          point.x < unit.stats.radius + 10 ||
          point.x > terrain.world.width - unit.stats.radius - 10 ||
          point.y < unit.stats.radius + 10 ||
          point.y > terrain.world.height - unit.stats.radius - 10
        )
          continue;
        const path = terrain.waypoint(unit, point, unit.stats.radius);
        if (Math.hypot(path.x - point.x, path.y - point.y) > B.arrivalEpsilon)
          continue;
        if (terrain.traversal?.sweptTerrain && !terrain.canMove(unit, point, unit.stats.radius))
          continue;
        const space = clearance(vx, vy);
        if (space < 0) continue;
        const score =
          Math.min(0, space) * 4 + Math.cos(angle) + (sign === side ? 0.1 : 0);
        if (score > bestScore) {
          bestScore = score;
          best = point;
        }
      }
    if (best !== unit) {
      unit.avoidance = { destination: best, until: time + B.steeringCommit };
    } else
      unit.avoidance = {
        destination: { x: unit.x, y: unit.y },
        until: time + B.steeringRetry,
        hold: true,
      };
    return best;
  }

  return { steerAroundAllies };
}
