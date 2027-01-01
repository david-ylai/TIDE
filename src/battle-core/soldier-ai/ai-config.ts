import type { MeleeBehavior, MeleeStyleId } from "../melee-behavior";
import type { BattleRules } from "../rules";

// Data only. Never keep formation routes, target locks or timers in these defaults.
export interface SoldierAI {
  readonly integrated?: true;
  readonly movingIntercept?: true;
  readonly globalPursuit?: true;
  readonly dynamicTargeting?: true;
  readonly distribution?: true;
  readonly arbitration?: true;
  readonly frontRank?: true;
  readonly envelopment?: true;
  readonly cavalryLanes?: true;
  readonly chargeWaves?: true;
  readonly armyAllocation?: true;
  readonly battleRecovery?: true;
  readonly attackBatch?: true;
  readonly movementSnapshot?: true;
  readonly bowVariant?: "lane" | "assist" | "both" | "hold" | "laneHold" | "assistHold";
  readonly bowCover?: true;
  readonly bowRanks?: true;
  readonly bowPreview?: true;
  readonly bowSlots?: true;
  readonly bowApproach?: true;
  readonly spearFacing?: true;
  readonly mountedFocus?: true;
  readonly mountedHandoff?: true;
  readonly mountedRoutes?: true;
  readonly mountedContinuity?: true;
  readonly pursuitRecovery?: true;
  readonly forwardTransit?: true;
  readonly closingStrike?: true;
  readonly stableApproach?: true;
  readonly continuousRunup?: true;
  readonly rollingTurn?: true;
  readonly mountedReentry?: true;
  readonly steadyCourse?: true;
  readonly coordinatedPursuit?: true;
  readonly shieldSupport?: true;
  readonly pikeInterception?: true;
  readonly breakthrough?: true;
  readonly contactBatch?: true;
  readonly momentumControl?: true;
  readonly momentumImpact?: true;
  readonly momentumRunup?: true;
  readonly simultaneousCharge?: true;
  readonly pairedCharge?: true;
  readonly pairedFront?: "standard" | "fast";
  readonly frontSchedule?: true;
  readonly mountedRecovery?: true;
  readonly flank: boolean;
  readonly recovery: boolean;
  readonly intercept: boolean;
  readonly coordination: boolean;
  readonly relief: boolean;
  readonly impact?: { readonly bonus: number; readonly second: number; readonly ticks: number; readonly stun: number };
}

export interface CavalryTrialRules {
  readonly handoff?: "contact" | "rejoin";
  readonly wedge?: true;
  readonly impactLine?: true;
  readonly individualMelee?: true;
  readonly conditionalLine?: true;
  readonly infantryFriendlyFootprint?: true;
  readonly approachPassageQueue?: true;
  readonly stableMeleeRoute?: true;
  readonly speedGain: number;
  readonly detourRatio: number;
  readonly laneMargin: number;
  readonly stallSeconds: number;
  readonly contactMargin: number;
}

export const aiTiming = Object.freeze({
  cavalryRefresh: .35,
  leadSeconds: .75,
  counterSeconds: 1.8,
  steerRadiansPerSecond: 2.4,
  staleChecks: 2,
  flankRefresh: .2,
  firstRetryDivisor: 3,
});

export const cavalryDefaults = Object.freeze({ speedGain: .18, detourRatio: 1.55, laneMargin: 11, stallSeconds: 1.8, contactMargin: 2.8 });
export const chargeImpact = Object.freeze({ bonus: 30, second: .75, ticks: 6, stun: 3 });
export const soldierTickRate = 20;

// Cumulative test presets, preserving the STEP 07 and STEP 08 replay version keys.
export const soldierPresets: readonly SoldierAI[] = Object.freeze(Array.from({ length: 6 }, (_, i) => Object.freeze({
  flank: true, recovery: i >= 1, intercept: i >= 2, ...(i >= 3 ? { impact: chargeImpact } : {}),
  coordination: i >= 4, relief: i >= 5,
})));
export const integratedPreset: SoldierAI = Object.freeze({ ...soldierPresets[5], integrated: true });

export const targetingDefaults = {
  formationPaceQuantile: 0.25,
  meleeStopInset: 0.5,
  targetClaimPenalty: 12,
  targetBehindPenalty: 24,
  targetLanePenalty: 0.35,
  targetHoldSeconds: 0.6,
  reserveLossFraction: 0.4,
  reserveLaneWidth: 30,
  archer: {
    preferredRangeRatio: 0.82,
    minimumSafeRange: 46,
    resumeFireRange: 74,
    decisionInterval: 0.15,
    switchCooldown: 0.6,
    maxRetreat: 80,
    blockedSeconds: 1.5,
    retrySeconds: 1,
    rearBias: 0.8,
  },
  cavalry: {
    maxRouteAttempts: 2,
    fallbackSeconds: 8,
    maxRouteSeconds: 18,
    routeTimeAllowance: 2,
    pikeLanePenalty: 5,
    laneClaimPenalty: 24,
  },
} satisfies BattleRules["ai"];

/** C.1 Sandbox only. Physical stats and body radii keep the existing V4 profiles. */
export const prototypeMeleeBehaviors = {
  sword: {
    weapon: "short", preferredGap: 3.5, ranks: 2, cohesionRadii: 23, wingRadii: 23,
    flankFormation: true, supportFromRear: false,
  },
  shield: {
    weapon: "short", preferredGap: 1.8, ranks: 2, cohesionRadii: 16, wingRadii: 8,
    flankFormation: false, supportFromRear: false, frontDefense: { dot: .7, damageFactor: .8 },
  },
  pike: {
    weapon: "reach", preferredGap: 21, ranks: 3, cohesionRadii: 23, wingRadii: 17,
    flankFormation: true, supportFromRear: true, rearProbeSeconds: 2.2,
  },
} satisfies Readonly<Record<MeleeStyleId, MeleeBehavior>>;

export interface TacticalParameters {
  readonly deploymentBearing?: true;
  readonly mountedNeighbourBearing?: true;
  readonly version: "v43-tactics-1";
  readonly interval: number;
  readonly commitment: number;
  readonly switchMargin: number;
  readonly stalledSeconds: number;
  readonly progressDistance: number;
  readonly lateralCost: number;
  readonly backwardCost: number;
  readonly crowdingCost: number;
  readonly supportBenefit: number;
  readonly roleBenefit: number;
}
/** Provisional utility costs, not the 70/30 design priority or official balance. */
export const tacticalParameters: TacticalParameters = Object.freeze({
  version: "v43-tactics-1" as const,
  interval: .5,
  commitment: 1.5,
  switchMargin: 28,
  stalledSeconds: 3,
  progressDistance: 8,
  lateralCost: .65,
  backwardCost: 2,
  crowdingCost: 70,
  supportBenefit: 32,
  roleBenefit: 35,
});

export const reservationTicks = Object.freeze({
  move: 4, attack: 12, fill: 8, flank: 8, gap: 6, landing: 6, lane: 12,
});
export const taskPriority = Object.freeze({
  safety: 0, passage: 0, windup: 1, impact: 1, defense: 2, attack: 3,
  charge: 4, fill: 4, gap: 5, flank: 5, reinforce: 6, march: 7, reserve: 8,
});

// Lateral, advance and voluntary retreat in body diameters, then idle ticks.
export const frontLimits = Object.freeze({
  shield: [0.75,1,0.5,12], sword: [2,2,1,6], pike: [1,1,1,8], mounted: [3,3,1.5,4],
} as const);

export const openingRules = Object.freeze({
  // Minimum clear width, unsupported and supported depth in body diameters.
  sword: [1.15,3,6], shield: [1.35,1,2], pike: [1.30,1.5,3], mounted: [1.40,4,8],
  gallop: [1.60,4,8],
} as const);
