import type { HeroKind, Point, Team, UnitKind } from "../model";

export interface CombatantSnapshot extends Point {
  readonly id: number;
  readonly kind: UnitKind | HeroKind;
  readonly hero: boolean;
  readonly team: Team;
  readonly heading: number;
}

// Optional, synchronous diagnostics. No references to mutable soldiers escape.
export interface DamageObservation {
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
  begin(phase: BattlePhase): void;
  end(): void;
}
