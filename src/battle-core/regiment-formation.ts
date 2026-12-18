import { Relief } from "./relief";
import type { SpatialIndex } from "./spatial-index";
import type { Point, Soldier, Squad } from "./domain";
import type { SquadPosition } from "./squad-tactics";
import type { BattleTerrain } from "./terrain";
import type { BattleRules } from "./rules";
import type { DecisionSchedule } from "./decision-schedule";
import { RegimentFlanks, type RegimentFlank } from "./regiment-flanks";
import { RegimentZones } from "./regiment-zones";
import { CavalryApproach } from "./cavalry-approach";
import type { FormationDecision, FormationStrategy } from "./formation-strategy";

export interface RegimentCommand {
  standby?: boolean;
  reliefTarget?: number;
  tactic?: FormationDecision;
  center: Point;
  destination: Point;
  heading: number;
  contactRadius: number;
  squadOffsets: Map<number, Point>;
  targetSquad?: number;
  front: Point;
  rear: Point;
  waiting: boolean;
  bracing: boolean;
  flankManeuver?: RegimentFlank;
  mountedContact?: { until: number; forward: Point; rejoin: boolean; retainMarch?: true; individualMelee?: true };
  joiningZone?: boolean;
  coordinating?: boolean;
}

export type FormationCommandPlanner = Pick<
  RegimentFormation,
  "commands" | "update" | "allowsPursuit" | "regroupGoal"
>;

export function createRegimentFormation(
  rules: BattleRules,
) {
  const { regiment: R, balance: B } = rules;

  /** Plans regiment intent only. No squad anchor or soldier position is written here. */
  class RegimentFormation {
    private readonly relief=rules.soldierAI?.relief ? new Relief(rules) : undefined;
    private refresh = 0;
    private time = 0;
    private readonly cavalry = rules.cavalryTrial ? new CavalryApproach(rules.cavalryTrial, rules.soldierAI?.intercept, rules.soldierAI?.integrated) : undefined;
    private readonly flanks = rules.regimentFlanks ? new RegimentFlanks(rules.dynamicFrontage?.continuousSupport,
      rules.meleeBehaviors) : undefined;
    private readonly zones = rules.regimentFlanks === "b2" || rules.regimentFlanks === "b3"
      ? new RegimentZones(rules.regimentFlanks === "b3", !!rules.sharedFrontage) : undefined;
    readonly commands = new Map<string, RegimentCommand>();
    constructor(
      squads: readonly Squad[],
      private readonly canCoordinate?: (groupId: string) => boolean,
      private readonly strategy?: FormationStrategy,
    ) {
      const groups = new Map<string, Squad[]>();
      for (const s of squads)
        if (s.regimentId) {
          const group = groups.get(s.regimentId) ?? [];
          group.push(s);
          groups.set(s.regimentId, group);
        }
      for (const [id, group] of groups) {
        const center = {
          x: group.reduce((n, s) => n + s.x, 0) / group.length,
          y: group.reduce((n, s) => n + s.y, 0) / group.length,
        };
        this.commands.set(id, {
          center,
          destination: { ...center },
          heading: 0,
          contactRadius: R.formation.contactRadius,
          front: { ...center },
          rear: { ...center },
          waiting: false,
          bracing: false,
          squadOffsets: new Map(
            group.map((s) => [s.id, { x: s.x - center.x, y: s.y - center.y }]),
          ),
        });
      }
    }
    update(
      positions: readonly SquadPosition[],
      terrain: BattleTerrain,
      dt: number,
      decisions?: DecisionSchedule,
      index?: SpatialIndex,
    ): void {
      const groups = new Map<string, SquadPosition[]>();
      const sides = [
        positions.filter((p) => p.squad.team === 0),
        positions.filter((p) => p.squad.team === 1),
      ];
      for (const p of positions)
        if (p.squad.regimentId) {
          const list = groups.get(p.squad.regimentId) ?? [];
          list.push(p);
          groups.set(p.squad.regimentId, list);
        }
      this.refresh -= dt;
      const retarget = this.refresh <= 0 && (decisions?.due("formationTactics") ?? true);
      if (retarget) this.refresh = R.formation.commandRefresh;
      this.strategy?.update(positions, this.commands, terrain, this.time + dt, decisions);
      if (this.relief && index) {
        for (const c of this.commands.values()) {
          c.standby=false;
          c.reliefTarget=undefined;
        }
        this.relief.update(positions,this.commands,terrain,this.time+dt,index);
      }
      const claims = new Map<string | number, number>();
      for (const [id, group] of groups) {
        const coordinated = this.canCoordinate?.(id) ?? true;
        const command = this.commands.get(id)!;
        command.coordinating = coordinated;
        command.bracing = false;
        const units = group.flatMap((p) => p.living),
          kind = group[0].squad.kind;
        let x = 0,
          y = 0,
          count = 0;
        for (const p of group) {
          const offset = command.squadOffsets.get(p.squad.id)!;
          x += (p.x - offset.x) * p.living.length;
          y += (p.y - offset.y) * p.living.length;
          count += p.living.length;
        }
        command.center = { x: x / count, y: y / count };
        const hold=group[0].squad.holdArea;
        if(hold) {
          command.destination=hold.center;
          command.targetSquad=undefined;
          command.flankManeuver=undefined;
          command.joiningZone=false;
          command.waiting=true;
          continue;
        }
        const enemies = sides[1 - group[0].squad.team];
        const backline = enemies.filter((p) => p.squad.kind === "archer");
        const candidates =
          !this.cavalry && kind === "cavalry" &&
          !terrain.definition.obstacles.length &&
          backline.length
            ? backline
            : enemies;
        const zones = kind === "infantry" && !terrain.highland ? this.zones : undefined;
        let enemy = candidates.find((p) => p.squad.id === command.targetSquad);
        const utilityTarget = this.strategy && this.strategy.controlsTarget?.(id) !== false;
        if (utilityTarget) {
          enemy = candidates.find(p => p.squad.id === this.strategy!.target(id));
        } else if (zones || retarget || !enemy) {
          decisions?.record("formationTactics");
          const cost = (p: SquadPosition) =>
            Math.hypot(
              (p.left + p.right) / 2 - command.center.x,
              (p.top + p.bottom) / 2 - command.center.y,
            ) +
            (coordinated
              ? (claims.get(p.squad.regimentId ?? p.squad.id) ?? 0)
              : 0) *
              R.formation.targetCrowding;
          enemy = zones ? zones.select(id, group, candidates, sides[group[0].squad.team], this.commands, terrain, cost,
            this.time + dt)
            : candidates.reduce<SquadPosition | undefined>(
            (best, p) => (!best || cost(p) < cost(best) ? p : best),
            undefined,
          );
        }
        if (command.reliefTarget !== undefined)
          enemy = candidates.find(p=>p.squad.id===command.reliefTarget) ?? enemy;
        const priorTarget = command.targetSquad;
        command.targetSquad = enemy?.squad.id;
        command.joiningZone = !!enemy && (utilityTarget
          ? (priorTarget !== undefined && priorTarget !== enemy.squad.id || !!command.joiningZone) &&
            !units.some(u => enemy!.living.some(v => Math.hypot(u.x-v.x,u.y-v.y) <=
              terrain.attackRange(u)+v.stats.radius && terrain.canAttack(u,v,u.kind==="archer")))
          : zones?.joining(id, group, enemy, terrain) ?? false);
        if (!enemy) {
          command.waiting = true;
          command.destination = { ...command.center };
          continue;
        }
        const key = enemy.squad.regimentId ?? enemy.squad.id,
          claim = coordinated ? (claims.get(key) ?? 0) : 0;
        if (coordinated) claims.set(key, claim + 1);
        // A depleted squad's historical slots are not its physical contact frontage.
        const target = enemy.living.reduce((best, u) =>
          Math.hypot(u.x - command.center.x, u.y - command.center.y) <
          Math.hypot(best.x - command.center.x, best.y - command.center.y)
            ? u
            : best,
        );
        const dx = target.x - command.center.x,
          dy = target.y - command.center.y,
          d = Math.hypot(dx, dy) || 1;
        const forward = { x: dx / d, y: dy / d },
          side = { x: -forward.y, y: forward.x };
        const local = units.map((u) => {
          const offset = command.squadOffsets.get(u.squad)!;
          return {
            unit: u,
            along:
              (offset.x + u.slotX) * forward.x + (offset.y + u.slotY) * forward.y,
          };
        });
        const ahead =
          kind === "archer"
            ? Math.min(...local.map((v) => v.along))
            : Math.max(...local.map((v) => v.along));
        const reach =
          kind === "archer"
            ? Math.min(...units.map((u) => terrain.attackRange(u))) * 0.85
            : units[0].stats.range;
        const breadth = Math.max(
          ...enemy.living.map((u) =>
            Math.abs((u.x - target.x) * side.x + (u.y - target.y) * side.y),
          ),
        );
        const rawLane =
          claim === 0
            ? 0
            : (claim % 2 ? 1 : -1) *
              Math.ceil(claim / 2) *
              R.formation.laneSpacing;
        const lane =
          Math.sign(rawLane) *
          Math.min(Math.abs(rawLane), breadth / 2, R.formation.engageLeash / 2);
        command.front = {
          x: target.x - forward.x * (reach + target.stats.radius) + side.x * lane,
          y: target.y - forward.y * (reach + target.stats.radius) + side.y * lane,
        };
        command.rear = {
          x: command.front.x - forward.x * R.formation.waitDepth,
          y: command.front.y - forward.y * R.formation.waitDepth,
        };
        command.heading = Math.atan2(forward.x, -forward.y);
        const front =
          kind === "archer"
            ? local
            : local.filter((v) => v.along >= ahead - B.slotSpacing);
        const engaged = front.filter(({ unit: u }) =>
          enemy!.living.some(
            (v) =>
              Math.hypot(u.x - v.x, u.y - v.y) <=
                terrain.attackRange(u) + v.stats.radius &&
              terrain.canAttack(u, v, u.kind === "archer"),
          ),
        ).length;
        command.bracing =
          kind === "spearman" &&
          front.some(({ unit: u }) =>
            enemy!.living.some((rider) => {
              const dx = rider.x - u.x,
                dy = rider.y - u.y,
                d = Math.hypot(dx, dy);
              return (
                rider.kind === "cavalry" &&
                d <= B.chargeRunup + B.pikeStopDistance &&
                d > 0 &&
                (Math.sin(u.heading) * dx - Math.cos(u.heading) * dy) / d >
                  B.pikeFrontalDot
              );
            }),
          );
        command.waiting =
          command.bracing ||
          engaged >=
            front.length *
              (kind === "archer"
                ? B.formationRangedContactFraction
                : B.formationContactFraction);
        command.destination = command.waiting
          ? { ...command.center }
          : {
              x: command.front.x - forward.x * ahead,
              y: command.front.y - forward.y * ahead,
            };
      }
      if (this.flanks) {
        this.time += dt;
        this.flanks.update(positions, this.commands, terrain, this.time, rules.soldierAI?.flank);
      }
      this.cavalry?.update(positions, this.commands, terrain, this.time, dt);
      if (this.relief) for (const c of this.commands.values()) if(c.standby) {
        c.waiting=true;
        c.destination={...c.center};
        c.flankManeuver=undefined;
      }
      this.strategy?.reconcile?.(this.commands, this.time);
      if (this.strategy) for (const [id, command] of this.commands)
        command.tactic = this.strategy.describe(id);
    }
    allowsPursuit(unit: Soldier, target: Point, slot: Point): boolean {
      if (!unit.regimentId) return true;
      const command = this.commands.get(unit.regimentId);
      if (!command) return false;
      // The march layer resolves a legal, current slot; old deployment offsets must
      // not become a second, contradictory pursuit anchor after a turn or ramp.
      return (
        Math.hypot(unit.x - slot.x, unit.y - slot.y) <=
          R.formation.regroupDistance &&
        Math.hypot(target.x - slot.x, target.y - slot.y) <=
          R.formation.engageLeash
      );
    }
    regroupGoal(
      unit: Soldier,
      destination: Point,
      terrain: BattleTerrain,
      slot?: Point,
    ): Point {
      const c = unit.regimentId && this.commands.get(unit.regimentId),
        offset = c && c.squadOffsets.get(unit.squad);
      if (!c || !offset || unit.garrison) return destination;
      const home = slot ?? {
        x: c.center.x + offset.x + unit.slotX,
        y: c.center.y + offset.y + unit.slotY,
      };
      const drift = Math.hypot(unit.x - home.x, unit.y - home.y);
      return drift > R.formation.regroupDistance &&
        Math.hypot(destination.x - home.x, destination.y - home.y) > drift &&
        terrain.canMove(unit, home, unit.stats.radius)
        ? home
        : destination;
    }
  }

  return { RegimentFormation };
}

export type RegimentFormation = InstanceType<ReturnType<typeof createRegimentFormation>["RegimentFormation"]>;
