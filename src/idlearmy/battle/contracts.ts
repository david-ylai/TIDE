import type {
  BattleView,
  Point,
  Team,
  UnitStats,
  Squad,
} from "../../battle-core/domain";
import type { FormationCommandPlanner } from "../../battle-core/regiment-formation";
import type { DecisionIntervals } from "../../battle-core/decision-schedule";
import type { ArmyProgress, FormationProgress } from "../progression";

export type UnitRole = "officer" | "soldier";

export interface ArmyDeployment {
  readonly progress: ArmyProgress;
  /** World-space front-rank centers, keyed by the owning army's formation ID. */
  readonly positions: Readonly<Record<string, Readonly<Point>>>;
}

export interface UnitProfile {
  readonly stats: Readonly<UnitStats>;
  readonly basePower: number;
}

export type BattleEndReason = "elimination" | "timeLimit";

export interface BattleOutcome {
  readonly reason: BattleEndReason;
  readonly resolution: "winner" | "draw" | "unresolved";
  readonly winnerArmyId: string | null;
  readonly remainingPower: readonly [number, number];
  readonly seconds: number;
}

export interface ArmySkillOrder {
  readonly armyId: string;
  readonly skillId: string;
  readonly target?: Readonly<Point>;
}

export interface BattlePolicies {
  /** Required injection: there is no production power or progression formula yet. */
  readonly unitProfile: (
    formation: Readonly<FormationProgress>,
    role: UnitRole,
    side: Team,
  ) => UnitProfile;
  /** Optional decisions on equal strength or simultaneous elimination. */
  readonly resolveTie?: (
    reason: BattleEndReason,
  ) => Team | "draw" | "unresolved";
  /** Opt-in for prototype battles only; early elimination settlement is not confirmed. */
  readonly stopOnElimination?: boolean;
  /** May replace the shared planner when V4 targeting/support rules are confirmed. */
  readonly createPlanner?: (
    squads: readonly Squad[],
    hasOfficerCommand: (groupId: string) => boolean,
  ) => FormationCommandPlanner;
  /** Reserved order port only; the foundation supplies no skill handler. */
  readonly requestArmySkill?: (
    order: ArmySkillOrder,
    view: BattleView,
  ) => boolean;
}

export interface ArmyBattleSetup {
  readonly armies: readonly [ArmyDeployment, ArmyDeployment];
  readonly scene: Omit<BattleView["setup"], "hero">;
  readonly policies: BattlePolicies;
  readonly decisionIntervals?: DecisionIntervals;
}
