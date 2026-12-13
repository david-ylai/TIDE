import type {
  BattleView,
  Point,
  Team,
  UnitStats,
  Squad,
} from "../../battle-core/domain";
import type { FormationCommandPlanner } from "../../battle-core/regiment-formation";
import type { DecisionIntervals } from "../../battle-core/decision-schedule";
import type { BattleRules } from "../../battle-core/rules";
import type { BattleMovementPolicy } from "../../battle-core/movement-policy";
import type { ArmyLimits } from "../data/foundation";
import type { ArmyProgress, FormationProgress } from "../progression";
import type { UnitCatalog } from "./unit-archetypes";
import type { TacticalParameters } from "../data/tactical-parameters";

export type UnitRole = "officer" | "soldier";

export interface ArmyDeployment {
  readonly progress: ArmyProgress;
  /** World-space front-rank centers, keyed by the owning army's formation ID. */
  readonly positions: Readonly<Record<string, Readonly<Point>>>;
  readonly holds?: Readonly<Record<string, number>>;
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

export interface ArmyBattleConfiguration {
  readonly tactics?: TacticalParameters;
  readonly unitCatalog?: UnitCatalog;
  readonly attackCadenceTrial?: true;
  readonly version: string;
  readonly rulesVersion: string;
  readonly rules: BattleRules;
  readonly limits: ArmyLimits;
  readonly decisionIntervals?: DecisionIntervals;
  readonly skills?: Readonly<Record<string, ArmySkillDefinition>>;
  readonly movement?: {
    readonly keepObstacleExitBounded: boolean;
    readonly regroup?: FormationRegroupParameters;
    readonly traversal?: BattleMovementPolicy;
  };
}

export interface FormationRegroupParameters {
  readonly startLag: number;
  readonly resumeLag: number;
  readonly marchScale: number;
  readonly maxTicks: number;
  readonly restTicks: number;
  readonly maxTrailingFraction: number;
}

export interface ArmySkillDefinition {
  readonly label: string;
}

export type RemainingUnitPower = (unit: Readonly<{
  basePower: number;
  hp: number;
  maxHp: number;
}>) => number;

export interface BattlePolicies {
  /** Required injection: there is no production power or progression formula yet. */
  readonly unitProfile: (
    formation: Readonly<FormationProgress>,
    role: UnitRole,
    side: Team,
    baseStats?: Readonly<UnitStats>,
  ) => UnitProfile;
  readonly remainingUnitPower?: RemainingUnitPower;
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
  /** Prototype strategy. It only reports an accepted cast and observed targets. */
  readonly requestArmySkill?: (
    order: ArmySkillOrder,
    view: BattleView,
    context: { readonly skill: ArmySkillDefinition; readonly nextUint32: () => number },
  ) => false | { readonly hitIds?: readonly number[] };
}

export interface ArmyBattleSetup {
  readonly armies: readonly [ArmyDeployment, ArmyDeployment];
  readonly scene: Omit<BattleView["setup"], "hero">;
  readonly policies: BattlePolicies;
  readonly decisionIntervals?: DecisionIntervals;
  readonly configuration?: ArmyBattleConfiguration;
  readonly seed?: number;
}
