import type { UnitKind } from "./domain";

export interface BattleMovementPolicy {
  readonly sweptTerrain: boolean;
  readonly sharedObstacleRoutes: boolean;
  readonly turnScale: Readonly<Record<UnitKind, number>>;
  readonly passage?: {
    readonly fileGap: number;
    readonly mouthClearance: number;
    readonly recoveryWindow: number;
    readonly reviewPermits?: true;
  };
}

export const angleDelta = (to: number, from: number): number =>
  Math.atan2(Math.sin(to - from), Math.cos(to - from));
