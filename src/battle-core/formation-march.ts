import type { FormationId, Point, Squad } from "./domain";
import type { SoldierStore } from "./soldier-store";
import type { SpatialIndex } from "./spatial-index";
import type { BattleTerrain } from "./terrain";
import type { SquadPosition } from "./squad-tactics";
import type { BattlefieldGeometry } from "./domain";
import type { RegimentCommand } from "./regiment-formation";
import type { AssaultRoute } from "./highland-tactics";
import type { createSquadTactics } from "./squad-tactics";
import type { createFormationLayout } from "./formation-layout";
import type { createFormationSlots } from "./formation-slots";
import type { BattleRules } from "./rules";
import type { DecisionSchedule } from "./decision-schedule";

export type FormationPacePolicy = (context: {
  readonly squad: Readonly<Squad>;
  readonly living: readonly Readonly<SquadPosition["living"][number]>[];
  readonly terrain: BattleTerrain;
  readonly goal: Point;
  readonly tick: number;
}) => number;

export function createFormationMarch(
  rules: BattleRules,
  squadTactics: ReturnType<typeof createSquadTactics>,
  formationLayout: ReturnType<typeof createFormationLayout>,
  formationSlots: ReturnType<typeof createFormationSlots>,
) {
  const { balance: B, ai: A, maps: battlefields } = rules;
  const { squadMarchOrigin, squadClearance } = squadTactics;
  const { formationHalfWidth, formationHomes } = formationLayout;
  const { isEngaged, planFrontlineReserves } = formationSlots;

  /** Sole anchor writer for grouped squads; callers provide regiment intent and route geometry. */
  function advanceRegimentSquads(
    positions: readonly SquadPosition[],
    commands: ReadonlyMap<string, RegimentCommand>,
    terrain: BattleTerrain,
    dt: number,
    routes: ReadonlyMap<number, Point>,
    assaults: ReadonlyMap<number, AssaultRoute>,
    tick = 0,
    marchPace?: FormationPacePolicy,
    sharedPaths?: Map<number, readonly Point[]>,
    decisions?: DecisionSchedule,
    passageSquads?: ReadonlySet<number>,
  ): void {
    for (const p of positions) {
      const { squad, living } = p;
      if (!squad.regimentId || squad.holdArea || passageSquads?.has(squad.id)) continue;
      const command = commands.get(squad.regimentId),
        offset = command?.squadOffsets.get(squad.id);
      if (!command || !offset) continue;
      if (living.every((u) => u.garrison)) {
        squad.x = p.x;
        squad.y = p.y;
        squad.advancing = false;
        continue;
      }
      const radius = Math.max(...living.map((u) => u.stats.radius));
      const assault = assaults.get(squad.id);
      if (assault?.goals) continue;
      const flank = squad.kind === "cavalry" && squad.order?.phase !== "advance";
      const origin = terrain.isFree(squad, radius) ? squad : living[0];
      const hold = command.waiting && !flank;
      let routeClearance = radius;
      let goal: Point;
      if (assault) {
        goal = terrain.navigation.waypoint(origin, assault.points, radius);
      } else if (sharedPaths && !hold) {
        const clearance = routeClearance = Math.ceil(squadClearance(p));
        const scheduled = flank && routes.has(squad.id) ? routes.get(squad.id)! : {
          x: command.destination.x + offset.x, y: command.destination.y + offset.y,
        };
        const target = {
          x: Math.max(clearance + 10, Math.min(terrain.world.width - clearance - 10, scheduled.x)),
          y: Math.max(clearance + 10, Math.min(terrain.world.height - clearance - 10, scheduled.y)),
        };
        // A command can stop in front of its target but inside a solid wall.
        // Use a legal approach point, not the obstacle's unrelated far edge.
        if (!terrain.isFree(target, clearance)) {
          const other = positions.find(candidate => candidate.squad.id === command.targetSquad);
          if (other && terrain.isFree(other, clearance)) Object.assign(target, { x: other.x, y: other.y });
        }
        const points = terrain.navigation.route(
          `formation:${squad.id}`, squad, target, clearance, decisions, command.targetSquad, true,
        );
        sharedPaths.set(squad.id, points);
        goal = terrain.navigation.waypoint(squad, points, clearance);
      } else if (flank && routes.has(squad.id)) {
        goal = terrain.waypoint(origin, routes.get(squad.id)!, radius);
      } else {
        goal = terrain.waypoint(
          origin,
          terrain.slot(
            {
              x: command.destination.x + offset.x,
              y: command.destination.y + offset.y,
            },
            radius,
          ),
          radius,
        );
      }
      if (hold) goal = terrain.canMove(origin, p, radius) ? p : origin;
      const speeds = living
        .filter((u) => u.stats.speed > 0)
        .map((u) => u.stats.speed);
      const speed = speeds.length
        ? Math.min(
            squad.kind === "cavalry" ? Infinity : B.squadAdvance,
            ...speeds,
          )
        : 0;
      const dx = goal.x - squad.x,
        dy = goal.y - squad.y,
        d = Math.hypot(dx, dy);
      const paceScale = marchPace && !hold && !flank && !assault
        ? marchPace({ squad, living, terrain, goal, tick })
        : 1;
      const travel = Math.min(d, speed * terrain.sample(origin.x, origin.y).speed * dt * paceScale);
      const next = {
        x: squad.x + (dx / (d || 1)) * travel,
        y: squad.y + (dy / (d || 1)) * travel,
      };
      // At a turn, tail rows can still be on the previous road segment. Pace the
      // anchor from a reachable member, not a centroid inside the mountain.
      const pace = assault || sharedPaths?.has(squad.id)
        ? (living
            .map((u) => ({ x: u.x - u.slotX, y: u.y - u.slotY }))
            .filter((q) => terrain.canMove(squad, q, radius))
            .reduce<Point | undefined>(
              (best, q) =>
                !best ||
                Math.hypot(q.x - squad.x, q.y - squad.y) <
                  Math.hypot(best.x - squad.x, best.y - squad.y)
                  ? q
                  : best,
              undefined,
            ) ?? p)
        : p;
      const lead = Math.hypot(next.x - pace.x, next.y - pace.y);
      if (lead > B.anchorLead) {
        const paced = {
          x: pace.x + ((next.x - pace.x) / lead) * B.anchorLead,
          y: pace.y + ((next.y - pace.y) / lead) * B.anchorLead,
        };
        // A mean of bodies on both sides of a corner may lie inside the cliff.
        // Never pull the route anchor through that mean; follow the shared road.
        if (terrain.canMove(squad, paced, routeClearance)) {
          next.x = paced.x;
          next.y = paced.y;
        }
      }
      squad.advancing = !hold && travel > B.arrivalEpsilon;
      if (terrain.canMove(squad, next, routeClearance)) {
        squad.x = next.x;
        squad.y = next.y;
      }
    }
  }

  const leadingOrigin = (values: number[], direction: number) =>
    values.sort((a, b) => (a - b) * direction)[
      Math.floor(values.length * A.formationPaceQuantile)
    ];

  class FormationMarch {
    private signature = "";
    private reformAt = 0;
    readonly anchors: [Point, Point];
    constructor(
      private readonly squads: Squad[],
      private readonly store: SoldierStore,
      private readonly world: BattlefieldGeometry = battlefields.legacy,
    ) {
      this.anchors = [
        { x: world.width / 2, y: world.frontY },
        { x: world.width / 2, y: world.height - world.frontY },
      ];
    }

    change(id: FormationId): void {
      const livingSquads = this.squads.filter((s) =>
        s.members.some((uid) => this.store.require(uid).hp > 0),
      );
      const homes = formationHomes(livingSquads, 0, id);
      for (const squad of livingSquads.filter((s) => s.team === 0)) {
        squad.formation = id;
        squad.pendingHome = homes.get(squad.id);
      }
    }

    advance(
      positions: readonly SquadPosition[],
      index: SpatialIndex,
      terrain: BattleTerrain,
      dt: number,
    ): void {
      for (const team of [0, 1] as const) {
        const grouped = positions.filter(
          (p) => p.squad.team === team && p.squad.regimentId,
        );
        const count = grouped.reduce((n, p) => n + p.living.length, 0);
        if (count) {
          this.anchors[team].x =
            grouped.reduce((n, p) => n + p.x * p.living.length, 0) / count;
          this.anchors[team].y =
            grouped.reduce((n, p) => n + p.y * p.living.length, 0) / count;
        }
      }
      // Regiment commands own their anchors. Legacy ungrouped armies retain this march.
      positions = positions.filter((p) => !p.squad.regimentId);
      if (!positions.length) return;
      this.reformAt -= dt;
      if (this.reformAt <= 0) {
        const signature = positions.map((p) => p.squad.id).join(",");
        if (this.signature && signature !== this.signature) {
          for (const team of [0, 1] as const) {
            const living = positions
              .filter((p) => p.squad.team === team)
              .map((p) => p.squad);
            if (!living.length) continue;
            const homes = formationHomes(
              this.squads.filter((s) => living.includes(s)),
              team,
              living[0].formation,
            );
            for (const s of living) s.pendingHome = homes.get(s.id);
          }
        }
        this.signature = signature;
        planFrontlineReserves(
          positions,
          this.store,
          terrain.definition.obstacles.length > 0,
        );
        this.reformAt = B.formationRefresh;
      }
      for (const team of [0, 1] as const) {
        const main = positions.filter(
          (p) =>
            p.squad.team === team &&
            (p.squad.kind !== "cavalry" ||
              terrain.definition.obstacles.length > 0),
        );
        if (!main.length) continue;
        const anchor = this.anchors[team],
          direction = team === 0 ? 1 : -1;
        const frontY = Math.min(...main.map((p) => p.squad.home!.y * direction));
        const front = main.filter(
          (p) => p.squad.home!.y * direction <= frontY + B.squadSpacingY / 2,
        );
        const units = front.flatMap((p) => p.living);
        const deployed = main.every((p) => p.squad.deploymentHome);
        const rangedFront = units.every((u) => u.kind === "archer");
        const opposing = positions.filter((p) => p.squad.team !== team);
        const enemyMain = opposing.filter((p) => p.squad.kind !== "cavalry");
        const enemies = enemyMain.length ? enemyMain : opposing;
        const enemy = enemies.reduce<SquadPosition | undefined>(
          (best, p) =>
            !best ||
            Math.hypot(p.x - anchor.x, p.y - anchor.y) <
              Math.hypot(best.x - anchor.x, best.y - anchor.y)
              ? p
              : best,
          undefined,
        );
        // An all-ranged remnant must reacquire an enemy behind it, not march off the map.
        const travelDirection = enemy
          ? Math.sign(
              units.reduce((sum, u) => sum + u.y, 0) / units.length - enemy.y,
            ) || direction
          : direction;
        const inRange = new Set<number>();
        for (const u of units) {
          const reach = terrain.attackRange(u);
          const target = index.nearest(u, reach + B.steeringQueryPadding);
          if (
            target &&
            terrain.canAttack(u, target, u.kind === "archer") &&
            Math.hypot(u.x - target.x, u.y - target.y) <=
              reach + target.stats.radius
          )
            inRange.add(u.id);
        }
        const stopped = inRange.size;
        // Only reachable leading lanes pace the shared anchor. Queued wings at the bridge
        // must not hold open central lanes at the entrance forever.
        const blockedFront = units.every(
          (u) => (u.stuck?.attempts ?? 0) >= B.stuckMaxAttempts,
        );
        const depletedFront =
          units.length <=
          front.length * B.squadSize * (1 - A.reserveLossFraction);
        const recoverQueue =
          terrain.definition.obstacles.length > 0 &&
          (blockedFront || depletedFront);
        const origins = (recoverQueue ? main : front).flatMap((p) =>
          p.living
            .filter(
              (u) =>
                (!rangedFront || !inRange.has(u.id)) &&
                terrain.isFree(
                  {
                    x: anchor.x + p.squad.home!.x + u.slotX,
                    y:
                      anchor.y +
                      p.squad.home!.y +
                      u.slotY -
                      direction * B.steeringLookahead,
                  },
                  u.stats.radius,
                ),
            )
            .map((u) => u.y - u.slotY - p.squad.home!.y),
        );
        if (!origins.length && rangedFront) continue;
        if (!origins.length) origins.push(anchor.y);
        const actualY = leadingOrigin(origins, travelDirection);
        const speed = Math.min(
          B.squadAdvance,
          ...units.filter((u) => u.stats.speed > 0).map((u) => u.stats.speed),
        );
        const step = speed * terrain.sample(anchor.x, anchor.y).speed * dt;
        if (
          stopped <
          units.length *
            (rangedFront
              ? B.formationRangedContactFraction
              : B.formationContactFraction)
        ) {
          const next = anchor.y - travelDirection * step;
          if ((actualY - next) * travelDirection < B.anchorLead) anchor.y = next;
        }
        if ((anchor.y - actualY) * travelDirection > B.anchorLead)
          anchor.y -=
            travelDirection *
            Math.min(step, (anchor.y - actualY) * travelDirection - B.anchorLead);
        anchor.y = Math.max(
          B.formationInset,
          Math.min(this.world.height - B.formationInset, anchor.y),
        );
        const frontOffsetX =
          front.reduce(
            (sum, p) =>
              sum + p.living.reduce((n, u) => n + p.squad.home!.x + u.slotX, 0),
            0,
          ) / units.length;
        const targetX = enemy
          ? enemy.x - (deployed ? frontOffsetX : 0)
          : anchor.x;
        const rangedOpposition = enemies.every((p) => p.squad.kind === "archer");
        if (
          enemy &&
          Math.abs(targetX - anchor.x) >
            // Once the opposing melee screen is gone, a deployed line must align
            // inside its pursuit leash. Keep the existing full-front battle pace.
            (rangedFront || (deployed && rangedOpposition)
              ? B.slotResume
              : this.world.width * 0.15)
        )
          anchor.x +=
            Math.sign(targetX - anchor.x) *
            Math.min(step, Math.abs(targetX - anchor.x));
        if (deployed) {
          // Keep the player's relative deployment, but dead wings no longer pin the
          // shared anchor. Surviving off-centre regiments can translate to an enemy.
          const left = Math.min(
            ...main.flatMap((p) =>
              p.living.map((u) => p.squad.home!.x + u.slotX - u.stats.radius),
            ),
          );
          const right = Math.max(
            ...main.flatMap((p) =>
              p.living.map((u) => p.squad.home!.x + u.slotX + u.stats.radius),
            ),
          );
          anchor.x = Math.max(
            -left,
            Math.min(this.world.width - right, anchor.x),
          );
        } else {
          const inset = Math.min(
            this.world.width / 2,
            formationHalfWidth(this.squads, team) + B.formationInset,
          );
          anchor.x = Math.max(
            inset,
            Math.min(this.world.width - inset, anchor.x),
          );
        }
        for (const p of main) {
          const squad = p.squad;
          const engaged = p.living.some(
            (u) => u.kind !== "archer" && isEngaged(u, this.store),
          );
          if (squad.pendingHome && !engaged) {
            const factor = Math.min(1, dt / B.formationTransition);
            squad.home!.x += (squad.pendingHome.x - squad.home!.x) * factor;
            squad.home!.y += (squad.pendingHome.y - squad.home!.y) * factor;
            if (
              Math.hypot(
                squad.pendingHome.x - squad.home!.x,
                squad.pendingHome.y - squad.home!.y,
              ) < B.slotArrival
            ) {
              squad.home = squad.pendingHome;
              squad.pendingHome = undefined;
            }
          }
          const goal = terrain.waypoint(
            squad,
            {
              x: anchor.x + squad.home!.x,
              y: anchor.y + squad.home!.y,
            },
            terrain.definition.obstacles.length ? squadClearance(p) : undefined,
          );
          const dx = goal.x - squad.x,
            dy = goal.y - squad.y,
            d = Math.hypot(dx, dy);
          const travel = Math.min(d, speed * terrain.sample(p.x, p.y).speed * dt);
          squad.advancing = travel > B.arrivalEpsilon;
          if (d > B.arrivalEpsilon) {
            squad.x += (dx / d) * travel;
            squad.y += (dy / d) * travel;
          }
          const origin = terrain.definition.obstacles.length
            ? squadMarchOrigin(p)
            : p;
          const drift = Math.hypot(squad.x - origin.x, squad.y - origin.y);
          if (drift > B.anchorLead) {
            squad.x = origin.x + ((squad.x - origin.x) / drift) * B.anchorLead;
            squad.y = origin.y + ((squad.y - origin.y) / drift) * B.anchorLead;
          }
        }
      }
    }
  }

  return { advanceRegimentSquads, FormationMarch };
}

export type FormationMarch = InstanceType<ReturnType<typeof createFormationMarch>["FormationMarch"]>;
