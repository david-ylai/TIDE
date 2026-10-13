import type { AttackType } from "../animation/animation-types";

export interface AttackAnimationProfile {
  id: AttackType;
  durationSeconds: number;
  windupEndPhase: number;
  impactPhase: number;
  recoveryStartPhase: number;
  releasePhase: number | null;
  projectileFlightSeconds: number;
  phaseNames: readonly string[];
}

export const attackAnimations: Record<AttackType, AttackAnimationProfile> = {
  sword: {
    id: "sword",
    durationSeconds: 0.92,
    windupEndPhase: 0.3,
    impactPhase: 0.43,
    recoveryStartPhase: 0.64,
    releasePhase: null,
    projectileFlightSeconds: 0,
    phaseNames: ["READY", "WINDUP", "STRIKE", "IMPACT", "FOLLOW_THROUGH", "RECOVERY"]
  },
  spear: {
    id: "spear",
    durationSeconds: 0.8,
    windupEndPhase: 0.28,
    impactPhase: 0.41,
    recoveryStartPhase: 0.6,
    releasePhase: null,
    projectileFlightSeconds: 0,
    phaseNames: ["READY", "RETRACT", "THRUST", "IMPACT", "HOLD", "RETURN"]
  },
  bow: {
    id: "bow",
    durationSeconds: 1.28,
    windupEndPhase: 0.56,
    impactPhase: 0.94,
    recoveryStartPhase: 0.72,
    releasePhase: 0.66,
    projectileFlightSeconds: 0.36,
    phaseNames: ["READY", "RAISE_BOW", "DRAW", "AIM", "RELEASE", "RECOVERY"]
  }
};

export function attackTypeForTroopIndex(troopTypeIndex: number): AttackType {
  if (troopTypeIndex === 1) return "spear";
  if (troopTypeIndex === 2) return "bow";
  return "sword";
}

export function semanticAttackPhase(type: AttackType, phase: number): string {
  const value = Math.max(0, Math.min(1, phase));
  if (type === "sword") {
    if (value <= 0.04) return "READY";
    if (value < 0.3) return "WINDUP";
    if (value < 0.43) return "STRIKE";
    if (value < 0.49) return "IMPACT";
    if (value < 0.64) return "FOLLOW_THROUGH";
    return "RECOVERY";
  }
  if (type === "spear") {
    if (value <= 0.04) return "READY";
    if (value < 0.28) return "RETRACT";
    if (value < 0.41) return "THRUST";
    if (value < 0.48) return "IMPACT";
    if (value < 0.6) return "HOLD";
    return "RETURN";
  }
  if (value <= 0.08) return "READY";
  if (value < 0.24) return "RAISE_BOW";
  if (value < 0.5) return "DRAW";
  if (value < 0.66) return "AIM";
  if (value < 0.72) return "RELEASE";
  return "RECOVERY";
}

