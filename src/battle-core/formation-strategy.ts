import type { SquadPosition } from "./squad-tactics";
import type { BattleTerrain } from "./terrain";
import type { RegimentCommand } from "./regiment-formation";
import type { DecisionSchedule } from "./decision-schedule";

export type FormationAction = "advance" | "defend" | "support" | "shoot" | "maneuver" | "engage" | "reserve";
export interface FormationCandidate {
  readonly target: number;
  readonly action: FormationAction;
  readonly eligible: boolean;
  readonly score: number;
  readonly routeLength: number;
  readonly claims: number;
  readonly reasons: readonly string[];
}
export interface FormationDecision {
  readonly authority: "utility" | "role-controller";
  readonly time: number;
  readonly role: string;
  readonly action: FormationAction;
  readonly target?: number;
  readonly reason: string;
  readonly changedAt: number;
  readonly candidates: readonly FormationCandidate[];
}
/** Target selection only. The shared planner remains the sole command writer. */
export interface FormationStrategy {
  update(positions: readonly SquadPosition[], commands: ReadonlyMap<string, RegimentCommand>,
    terrain: BattleTerrain, time: number, schedule?: DecisionSchedule): void;
  target(id: string): number | undefined;
  controlsTarget?(id: string): boolean;
  describe(id: string): FormationDecision | undefined;
  reconcile?(commands: ReadonlyMap<string, RegimentCommand>, time: number): void;
}
