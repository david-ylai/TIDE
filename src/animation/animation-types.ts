export type AttackType = "sword" | "spear" | "bow";
export type AnimationQuality = "low" | "medium" | "high";
export type AnimationLabMode = "idle" | "march" | "frontline" | "volley" | "mixed";

export enum SoldierActionState {
  Idle = 0,
  Marching = 1,
  Ready = 2,
  Windup = 3,
  Strike = 4,
  Recovery = 5,
  Hit = 6,
  Dying = 7,
  Routed = 8
}

export interface AttackDamagePayload {
  damage: number;
  seed: number;
  ranged: boolean;
}

export interface AttackEvent {
  id: number;
  attackerGroupId: number;
  attackerSoldierId: number;
  targetGroupId: number;
  visualSoldierIds: number[];
  actionStartTick: number;
  releaseTick: number;
  impactTick: number;
  recoveryEndTick: number;
  actionDurationTicks: number;
  attackType: AttackType;
  damagePayload: AttackDamagePayload;
  resolvedFlag: boolean;
  projectileTriggered: boolean;
}

export interface AnimationMetrics {
  activeFullAnimations: number;
  simplifiedAnimations: number;
  idleSoldiers: number;
  frontlineSoldiers: number;
  animationUpdateMs: number;
  memoryEstimateBytes: number;
}

export function isAttackActionState(state: number): boolean {
  return state === SoldierActionState.Windup ||
    state === SoldierActionState.Strike ||
    state === SoldierActionState.Recovery;
}

