import type { HeroKind, Point, Team, UnitKind } from "./domain";
import type { DecisionLayer } from "./decision-schedule";

export interface CombatantSnapshot extends Readonly<Point> {
  readonly archetypeId?: string;
  readonly id: number;
  readonly kind: UnitKind | HeroKind;
  readonly hero: boolean;
  readonly team: Team;
  readonly heading: number;
}

// Optional, synchronous diagnostics. No references to mutable soldiers escape.
export interface DamageObservation {
  readonly defense?: Readonly<{sector:"front"|"side"|"back";dot:number;factor:number;origin:Readonly<Point>}>;
  readonly source: CombatantSnapshot;
  readonly target: CombatantSnapshot;
  readonly at: number;
  readonly damage: number;
  readonly killed: boolean;
  readonly charge: boolean;
}
export type DamageObserver = (event: DamageObservation) => void;

export type BattlePhase =
  "spatial" | "movement" | "collision" | "motion" | "combat" | "result";

/** Opt-in, synchronous timing boundaries; no mutable battle data is provided. */
export interface BattleStepObserver {
  /** Optional exclusive movement boundaries, in execution order. */
  movement?(part: MovementPart): void;
  begin(phase: BattlePhase): void;
  end(): void;
  /** Actual decision attempts when an explicit decision schedule is supplied. */
  decision?(layer: DecisionLayer, tick: number): void;
}

// Each mark ends the previous part. The following collision phase ends the last one.
export type MovementPart =
  | "prepare" | "strategy" | "relief" | "allocation" | "orders" | "flanks"
  | "mounted" | "mountedSearch" | "pursuit" | "routes" | "march"
  | "front" | "fill" | "envelopment" | "recovery" | "claims" | "resolve"
  | "units" | "step";
export type MovementMark = (part: MovementPart) => void;
