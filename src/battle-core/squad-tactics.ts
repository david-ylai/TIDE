import type { Point, Soldier, Squad, SquadOrder } from "./domain";
import type { SoldierStore } from "./soldier-store";
import type { BattleTerrain } from "./terrain";
import type { RegimentCommand } from "./regiment-formation";
import type { createTiming } from "./timing";
import type { BattleRules } from "./rules";
import type { DecisionSchedule } from "./decision-schedule";

export interface SquadPosition extends Point {
  squad: Squad;
  living: Soldier[];
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export function createSquadTactics(
  rules: BattleRules,
  timing: ReturnType<typeof createTiming>,
) {
  const { balance: B, charge: R, ai: A } = rules;
  const { dueTick, tickAtTime } = timing;

  /** Reachable leading members pace a column; a rear queue must not pin its head. */
  function squadMarchOrigin(position: SquadPosition): Point {
    const direction = position.squad.team === 0 ? 1 : -1;
    const row = Math.min(...position.living.map((u) => u.slotY * direction));
    let x = 0,
      y = 0,
      count = 0;
    for (const u of position.living)
      if (u.slotY * direction === row) {
        x += u.x - u.slotX;
        y += u.y - u.slotY;
        count++;
      }
    return { x: x / count, y: y / count };
  }

  function squadClearance(position: SquadPosition): number {
    let radius = 0;
    for (const u of position.living)
      radius = Math.max(radius, Math.abs(u.slotX) + u.stats.radius);
    return radius;
  }

  function locateSquads(
    squads: readonly Squad[],
    store: SoldierStore,
  ): SquadPosition[] {
    const positions: SquadPosition[] = [];
    for (const squad of squads) {
      const living = squad.members
        .map((id) => store.require(id))
        .filter((u) => u.hp > 0);
      if (!living.length) continue;
      let x = 0,
        y = 0,
        left = Infinity,
        right = -Infinity,
        top = Infinity,
        bottom = -Infinity;
      for (const u of living) {
        x += u.x - u.slotX;
        y += u.y - u.slotY;
        left = Math.min(left, u.x - u.stats.radius);
        right = Math.max(right, u.x + u.stats.radius);
        top = Math.min(top, u.y - u.stats.radius);
        bottom = Math.max(bottom, u.y + u.stats.radius);
      }
      positions.push({
        squad,
        living,
        x: x / living.length,
        y: y / living.length,
        left,
        right,
        top,
        bottom,
      });
    }
    return positions;
  }

  function planSquadRoutes(
    positions: readonly SquadPosition[],
    terrain: BattleTerrain,
    time: number,
    commands?: ReadonlyMap<string, RegimentCommand>,
    decisions?: DecisionSchedule,
  ): Map<number, Point> {
    const routes = new Map<number, Point>();
    const regimentOrders = new Map<string, SquadOrder>();
    const byId = new Map(positions.map((p) => [p.squad.id, p]));
    const claims = new Map<number, number>();
    const sides = [
      positions.filter((p) => p.squad.team === 0),
      positions.filter((p) => p.squad.team === 1),
    ];
    const backlines = sides.map((side) =>
      side.filter((p) => p.squad.kind === "archer"),
    );
    const frontlines = sides.map((side) =>
      side.filter((p) => p.squad.kind !== "archer" && p.squad.kind !== "cavalry"),
    );
    const laneClaims = [
      [0, 0],
      [0, 0],
    ];
    for (const position of positions) {
      const { squad } = position;
      const shared = squad.regimentId
        ? regimentOrders.get(squad.regimentId)
        : undefined;
      if (shared)
        squad.order = {
          ...shared,
          routeProgress: squad.order?.routeProgress ?? shared.routeProgress,
        };
      const enemies = sides[1 - squad.team];
      if (!enemies.length) continue;
      const backline = backlines[1 - squad.team];
      const defenders = frontlines[1 - squad.team];
      let flank =
        !rules.cavalryTrial && squad.kind === "cavalry" &&
        terrain.definition.obstacles.length === 0 &&
        time >= (squad.order?.fallbackUntil ?? 0);
      let target = squad.order && byId.get(squad.order.targetSquad);
      const command = squad.regimentId
        ? commands?.get(squad.regimentId)
        : undefined;
      const commanded =
        command?.targetSquad === undefined
          ? undefined
          : byId.get(command.targetSquad);
      const commandChanged = commanded && target?.squad.id !== commanded.squad.id;
      if (commandChanged) target = commanded;
      const progress = squad.order?.routeProgress;
      const travelling = position.living.some(
        (u) =>
          u.raid?.phase === "outward" ||
          u.raid?.phase === "bypass" ||
          u.raid?.phase === "runup",
      );
      const failed =
        flank &&
        travelling &&
        progress &&
        (time - progress.since >= R.raidReplanSeconds ||
          time >= (squad.order?.routeDeadline ?? Infinity));
      const attempts = failed ? (squad.order?.routeAttempts ?? 0) + 1 : 0;
      if (failed && attempts >= A.cavalry.maxRouteAttempts) flank = false;
      if (
        !shared &&
        (!squad.order ||
          !target ||
          (!flank &&
            ((time >= squad.order!.reconsiderAt && (decisions?.due("pathPlanning") ?? true)) ||
              squad.order!.phase !== "advance")) ||
          failed ||
          (flank && squad.order?.phase === "advance") ||
          (flank && backline.length > 0 && target.squad.kind !== "archer") ||
          commandChanged)
      ) {
        decisions?.record("pathPlanning");
        const candidates = commanded
          ? [commanded]
          : flank && backline.length
            ? backline
            : enemies;
        target = candidates.reduce((best, p) => {
          const cost = (v: SquadPosition) =>
            Math.hypot(v.x - position.x, v.y - position.y) +
            (claims.get(v.squad.id) ?? 0) * B.targetCrowdingCost +
            (flank && !backline.length
              ? v.living.length * B.targetCrowdingCost
              : 0);
          return cost(p) < cost(best) ? p : best;
        });
        const sameTarget = squad.order?.targetSquad === target.squad.id;
        let side =
          (failed ? (-squad.order!.side as -1 | 1) : squad.order?.side) ??
          (position.x < target.x
            ? -1
            : position.x > target.x
              ? 1
              : squad.id % 2
                ? 1
                : -1);
        if (flank && !squad.order) {
          const routeTarget = target;
          const laneCost = (sign: -1 | 1) => {
            const edge =
              sign < 0
                ? Math.min(routeTarget.left, ...defenders.map((p) => p.left))
                : Math.max(routeTarget.right, ...defenders.map((p) => p.right));
            const x = Math.max(
              B.flankEdgeInset,
              Math.min(
                terrain.world.width - B.flankEdgeInset,
                edge + sign * B.flankClearance,
              ),
            );
            const pikes = defenders.reduce(
              (n, p) =>
                n +
                (p.squad.kind === "spearman" && (p.x - routeTarget.x) * sign >= 0
                  ? p.living.length
                  : 0),
              0,
            );
            return (
              Math.abs(x - position.x) +
              pikes * A.cavalry.pikeLanePenalty +
              laneClaims[squad.team][sign < 0 ? 0 : 1] *
                A.cavalry.laneClaimPenalty
            );
          };
          const left = laneCost(-1),
            right = laneCost(1);
          if (left !== right) side = left < right ? -1 : 1;
        }
        squad.order = {
          targetSquad: target.squad.id,
          side,
          phase: flank
            ? sameTarget && !failed && squad.order?.phase !== "advance"
              ? squad.order!.phase
              : "outward"
            : "advance",
          laneX: squad.order?.laneX ?? position.x,
          reconsiderAt: time + B.tacticalRefresh,
          destination: { x: target.x, y: target.y },
          role: flank
            ? "flanker"
            : squad.kind === "archer"
              ? "ranged"
              : "frontline",
          issuedAtTick: tickAtTime(time),
          holdUntilTick: dueTick(time + B.tacticalRefresh, time),
          invalidWhen: flank
            ? ["targetDead", "targetRoleChanged", "terrainBlocked"]
            : ["targetDead", "holdExpired"],
          routeProgress: { x: position.x, y: position.y, since: time },
          routeAttempts: attempts,
          routeDeadline:
            time +
            Math.max(
              A.cavalry.maxRouteSeconds,
              (Math.hypot(target.x - position.x, target.y - position.y) /
                Math.max(1, position.living[0].stats.speed)) *
                A.cavalry.routeTimeAllowance,
            ),
          fallbackUntil:
            failed && !flank
              ? time + A.cavalry.fallbackSeconds
              : squad.order?.fallbackUntil,
        };
        if (failed)
          for (const unit of position.living) {
            if (unit.raid?.phase === "engaged" || unit.raid?.phase === "reform")
              continue;
            unit.raid = undefined;
            unit.avoidance = undefined;
          }
      }
      if (!target) continue;
      claims.set(target.squad.id, (claims.get(target.squad.id) ?? 0) + 1);
      const order = squad.order!;
      if (flank) laneClaims[squad.team][order.side < 0 ? 0 : 1]++;
      if (
        order.routeProgress &&
        Math.hypot(
          position.x - order.routeProgress.x,
          position.y - order.routeProgress.y,
        ) >= R.raidProgress
      )
        order.routeProgress = { x: position.x, y: position.y, since: time };
      let destination: Point = {
        // Preserve lateral approach lanes instead of collapsing every squad onto the army centroid.
        x: Math.max(target.left, Math.min(target.right, position.x)),
        y: squad.team === 0 ? target.bottom : target.top,
      };
      if (flank && order.phase !== "advance") {
        const front = defenders.length ? defenders : enemies;
        const edge =
          order.side === -1
            ? Math.min(...front.map((p) => p.left))
            : Math.max(...front.map((p) => p.right));
        if (order.phase === "outward") {
          order.laneX = Math.max(
            B.flankEdgeInset,
            Math.min(
              terrain.world.width - B.flankEdgeInset,
              order.side === -1
                ? Math.min(position.x, edge - B.flankClearance)
                : Math.max(position.x, edge + B.flankClearance),
            ),
          );
        }
        destination = { x: order.laneX, y: (target.top + target.bottom) / 2 };
      }
      order.destination = destination;
      routes.set(squad.id, destination);
      if (squad.regimentId && !shared)
        regimentOrders.set(squad.regimentId, order);
    }
    return routes;
  }

  /** Each rider completes its own route; a blocked leader cannot stop an entire wing. */
  function riderDestination(
    unit: Soldier,
    squad: Squad,
    target: SquadPosition | undefined,
    time = 0,
    worldWidth: number = B.width,
  ): Point | undefined {
    if (!isBacklineRaid(squad) || !target) {
      unit.raid = undefined;
      return undefined;
    }
    const order = squad.order!;
    if (unit.raid?.targetSquad !== target.squad.id) {
      unit.raid = { targetSquad: target.squad.id, phase: "outward" };
      unit.avoidance = undefined;
    }
    const laneX = Math.max(
      B.flankEdgeInset,
      Math.min(worldWidth - B.flankEdgeInset, order.laneX + unit.slotX),
    );
    if (
      unit.raid.phase === "outward" &&
      (unit.x - laneX) * order.side >= -B.flankArrival
    )
      unit.raid.phase = "bypass";
    const approachY =
      (target.top + target.bottom) / 2 + unit.slotY * (squad.team === 0 ? 1 : -1);
    if (
      unit.raid.phase === "bypass" &&
      (unit.y - approachY) * (unit.team === 0 ? 1 : -1) <= B.flankArrival
    )
      unit.raid.phase = "runup";
    if (unit.raid.phase === "outward") return { x: laneX, y: unit.y };
    if (unit.raid.phase === "bypass") return { x: laneX, y: approachY };
    if (unit.raid.phase === "reform") {
      if (time < (unit.raid.reformUntil ?? 0)) return unit;
      unit.raid.phase = "engaged";
    }
    const enemy = target.living.reduce((best, candidate) =>
      Math.hypot(candidate.x - unit.x, candidate.y - unit.y) <
      Math.hypot(best.x - unit.x, best.y - unit.y)
        ? candidate
        : best,
    );
    const distance = Math.hypot(enemy.x - unit.x, enemy.y - unit.y);
    if (distance <= unit.stats.range + enemy.stats.radius)
      unit.raid.phase = "engaged";
    else if (unit.raid.phase === "engaged" && distance > B.chargeRunup)
      unit.raid.phase = "runup";
    return enemy;
  }

  function isFlanking(squad: Squad | undefined): boolean {
    return squad?.order?.phase === "outward" || squad?.order?.phase === "bypass";
  }

  function isBacklineRaid(squad: Squad | undefined): boolean {
    return (
      squad?.kind === "cavalry" &&
      squad.order !== undefined &&
      squad.order.phase !== "advance"
    );
  }

  return { squadMarchOrigin, squadClearance, locateSquads, planSquadRoutes, riderDestination, isFlanking, isBacklineRaid };
}
