import { createBattleKernel } from "../../battle-core/kernel";
import { frontPlateau } from "../data/prototype-terrain";
import { idleArmyPrototypeRules } from "../data/prototype-battle-rules";
import { idleArmyRules } from "../data/foundation";
import type { ArmyBattleConfiguration } from "./contracts";
import { validateConfiguration } from "./validation";
import type { BattleRules } from "../../battle-core/rules";
import { prototypeMeleeBehaviors } from "../data/prototype-melee";

function freezeData<T>(value: T): T {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) freezeData(child);
    Object.freeze(value);
  }
  return value;
}

export function snapshotBattleConfiguration(configuration: ArmyBattleConfiguration): ArmyBattleConfiguration {
  const clone = structuredClone(configuration);
  validateConfiguration(clone);
  return freezeData(clone);
}

export const foundationBattleConfiguration = snapshotBattleConfiguration({
  version: "prototype-v1",
  rulesVersion: "v4-foundation-v1",
  rules: idleArmyPrototypeRules,
  limits: idleArmyRules,
});
export const firstMovementConfiguration = snapshotBattleConfiguration({
  ...foundationBattleConfiguration,
  version: "prototype-v41-v1",
  rulesVersion: "v4-movement-v1",
  movement: {
    keepObstacleExitBounded: true,
    // Local, pre-contact catch-up only. Not a formal narrow-terrain or reserve rule.
    regroup: { startLag: 24, resumeLag: 7, marchScale: 0.45, maxTicks: 64, restTicks: 24, maxTrailingFraction: 0.25 },
  },
});
export const secondMovementConfiguration = snapshotBattleConfiguration({
  ...firstMovementConfiguration,
  version: "prototype-v41-v2",
  rulesVersion: "v4-movement-v2",
  movement: {
    ...firstMovementConfiguration.movement!,
    traversal: {
      sweptTerrain: true,
      sharedObstacleRoutes: true,
      // Prototype lane tests, not production unit balance.
      turnScale: { infantry: 1, spearman: 1, archer: 1, cavalry: 0.65 },
    },
  },
});
export const defaultBattleConfiguration = snapshotBattleConfiguration({
  ...secondMovementConfiguration,
  version: "prototype-v41-v3",
  rulesVersion: "v4-movement-v3",
  movement: {
    ...secondMovementConfiguration.movement!,
    traversal: {
      ...secondMovementConfiguration.movement!.traversal!,
      passage: { fileGap: 1, mouthClearance: 9, recoveryWindow: 2.5 },
    },
  },
});
export const idleArmyRuntime = Object.freeze({
  kernel: createBattleKernel(defaultBattleConfiguration.rules),
});

export const firstEngagementConfiguration = snapshotBattleConfiguration({
  ...defaultBattleConfiguration,
  version: "prototype-v42-v1",
  rulesVersion: "v4-engagement-v1",
  rules: { ...defaultBattleConfiguration.rules, engagement: "v1" },
  movement: {
    ...defaultBattleConfiguration.movement!,
    traversal: {
      ...defaultBattleConfiguration.movement!.traversal!,
      passage: { ...defaultBattleConfiguration.movement!.traversal!.passage!, reviewPermits: true },
    },
  },
});

export const frontlineConfiguration = snapshotBattleConfiguration({
  ...firstEngagementConfiguration,
  version: "prototype-v42-frontline-v1",
  rulesVersion: "v4-frontline-v1",
  rules: { ...firstEngagementConfiguration.rules, frontline: "v1" },
});

export const combatQualityConfiguration = snapshotBattleConfiguration({
  ...frontlineConfiguration,
  version: "prototype-v42-frontline-v2",
  rulesVersion: "v4-frontline-v2",
  rules: { ...frontlineConfiguration.rules, frontline: "v2" },
});

export const activeFrontlineConfiguration = snapshotBattleConfiguration({
  ...combatQualityConfiguration,
  version: "prototype-v42-frontline-v3",
  rulesVersion: "v4-frontline-v3",
  rules: { ...combatQualityConfiguration.rules, frontline: "v3" },
});

export const engagementExperimentConfiguration = snapshotBattleConfiguration({
  ...activeFrontlineConfiguration,
  version: "prototype-v42-engagement-experiment-1",
  rulesVersion: "v4-engagement-experiment-1",
  rules: {
    ...activeFrontlineConfiguration.rules,
    frontline: "experiment",
    balance: { ...activeFrontlineConfiguration.rules.balance, meleeKnockback: 0 },
  },
});

export const phaseA1MovementScale = 1.10;
export const pressureComparisonConfiguration = snapshotBattleConfiguration({
  ...engagementExperimentConfiguration,
  version: "prototype-v42-pressure-1-equal-speed",
  rulesVersion: "v4-engagement-pressure-1",
  rules: { ...engagementExperimentConfiguration.rules, frontline: "pressure" },
});
export const pressurePlaytestConfiguration = snapshotBattleConfiguration({
  ...pressureComparisonConfiguration,
  version: "prototype-v42-pressure-1-playtest",
  rules: {
    ...pressureComparisonConfiguration.rules,
    balance: {
      ...pressureComparisonConfiguration.rules.balance,
      squadAdvance: pressureComparisonConfiguration.rules.balance.squadAdvance * phaseA1MovementScale,
    },
    unitProfiles: Object.fromEntries(Object.entries(pressureComparisonConfiguration.rules.unitProfiles)
      .map(([kind, stats]) => [kind, { ...stats, speed: stats.speed * phaseA1MovementScale }])) as BattleRules["unitProfiles"],
  },
});

export const phaseA2MovementScale = 1.05;
export const twoRankComparisonConfiguration = snapshotBattleConfiguration({
  ...pressurePlaytestConfiguration,
  version: "prototype-v42-two-rank-1-equal-speed",
  rulesVersion: "v4-engagement-two-rank-1",
  rules: { ...pressurePlaytestConfiguration.rules, frontline: "two-rank" },
});
export const twoRankPlaytestConfiguration = snapshotBattleConfiguration({
  ...twoRankComparisonConfiguration,
  version: "prototype-v42-two-rank-1-playtest",
  rules: {
    ...twoRankComparisonConfiguration.rules,
    balance: {
      ...twoRankComparisonConfiguration.rules.balance,
      squadAdvance: twoRankComparisonConfiguration.rules.balance.squadAdvance * phaseA2MovementScale,
    },
    unitProfiles: Object.fromEntries(Object.entries(twoRankComparisonConfiguration.rules.unitProfiles)
      .map(([kind, stats]) => [kind, { ...stats, speed: stats.speed * phaseA2MovementScale }])) as BattleRules["unitProfiles"],
  },
});

export const contactWrapConfiguration = snapshotBattleConfiguration({
  ...twoRankPlaytestConfiguration,
  version: "prototype-v42-contact-wrap-1",
  rulesVersion: "v4-engagement-contact-wrap-1",
  rules: { ...twoRankPlaytestConfiguration.rules, frontline: "contact-wrap" },
});

export const phaseB1AttackFrequency = 1.15;
export const regimentFlankConfiguration = snapshotBattleConfiguration({
  ...contactWrapConfiguration,
  version: "prototype-v42-regiment-flanks-1",
  rulesVersion: "v4-engagement-regiment-flanks-1",
  rules: { ...contactWrapConfiguration.rules, regimentFlanks: "b1" },
});

export function fasterRegimentTrial(configuration: ArmyBattleConfiguration): ArmyBattleConfiguration {
  return snapshotBattleConfiguration({
    ...configuration, version: configuration.version + "-fast",
    rules: { ...configuration.rules, unitProfiles: Object.fromEntries(Object.entries(configuration.rules.unitProfiles)
      .map(([kind, stats]) => [kind, { ...stats, interval: stats.interval / phaseB1AttackFrequency }])) as BattleRules["unitProfiles"] },
  });
}

export const regimentFlankFastConfiguration = fasterRegimentTrial(regimentFlankConfiguration);

export const regimentSupportConfiguration = snapshotBattleConfiguration({
  ...regimentFlankConfiguration,
  version: "prototype-v42-regiment-support-1",
  rulesVersion: "v4-engagement-regiment-support-1",
  rules: { ...regimentFlankConfiguration.rules, regimentFlanks: "b2" },
});
export const regimentSupportFastConfiguration = fasterRegimentTrial(regimentSupportConfiguration);

export const regimentTacticsConfiguration = snapshotBattleConfiguration({
  ...regimentSupportConfiguration,
  version: "prototype-v42-regiment-tactics-1",
  rulesVersion: "v4-engagement-regiment-tactics-1",
  rules: { ...regimentSupportConfiguration.rules, regimentFlanks: "b3" },
});
export const regimentTacticsFastConfiguration = fasterRegimentTrial(regimentTacticsConfiguration);

export const compactContactConfiguration = snapshotBattleConfiguration({
  ...regimentTacticsConfiguration,
  version: "prototype-v42-b4-density",
  rulesVersion: "v4-engagement-compact-contact-1",
  rules: { ...regimentTacticsConfiguration.rules,
    balance: { ...regimentTacticsConfiguration.rules.balance, softCollision: .78 },
    meleeContact: { enemyScale: .84, preferredGap: 3.5 },
  },
});

export const phaseB4AttackFrequency = 1.4;
const phaseB4WindupRatio = .75;
export function b4CadenceTrial(configuration: ArmyBattleConfiguration): ArmyBattleConfiguration {
  return snapshotBattleConfiguration({
    ...configuration, version: configuration.version + "-140",
    attackCadenceTrial: true,
    rules: { ...configuration.rules, unitProfiles: Object.fromEntries(Object.entries(configuration.rules.unitProfiles)
      .map(([kind, stats]) => [kind, { ...stats, interval: stats.interval / phaseB4AttackFrequency,
        windup: Math.min(stats.windup * phaseB4WindupRatio, stats.interval / phaseB4AttackFrequency) }])) as BattleRules["unitProfiles"] },
  });
}
export const compactCadenceConfiguration = b4CadenceTrial(compactContactConfiguration);

export const independentCommandConfiguration = snapshotBattleConfiguration({
  ...compactContactConfiguration,
  version: "prototype-v42-b4-command",
  rulesVersion: "v4-engagement-independent-command-1",
  rules: { ...compactContactConfiguration.rules, independentFormationCommand: true },
});

export const sharedFrontageConfiguration = snapshotBattleConfiguration({
  ...independentCommandConfiguration,
  version: "prototype-v42-b4-shared",
  rulesVersion: "v4-engagement-shared-frontage-1",
  rules: { ...independentCommandConfiguration.rules,
    sharedFrontage: { linkRadii: 16, reachRadii: 24, surplusFraction: .45 },
  },
});
export const sharedFrontageFastConfiguration = b4CadenceTrial(sharedFrontageConfiguration);

export const bearingConfiguration = snapshotBattleConfiguration({
  ...sharedFrontageFastConfiguration,
  version: "prototype-v42-b5-bearing-140",
  rulesVersion: "v4-engagement-local-bearing-1",
  rules: { ...sharedFrontageFastConfiguration.rules, dynamicFrontage: { reconsiderSeconds: .6, turnDot: .58 } },
});
export const recoveryConfiguration = snapshotBattleConfiguration({
  ...bearingConfiguration,
  version: "prototype-v42-b5-recovery-140",
  rulesVersion: "v4-engagement-active-recovery-1",
  rules: { ...bearingConfiguration.rules,
    dynamicFrontage: { ...bearingConfiguration.rules.dynamicFrontage!, recovery: { rescan: .3, reposition: .5, release: 1 } },
  },
});
export const continuousFrontageConfiguration = snapshotBattleConfiguration({
  ...recoveryConfiguration,
  version: "prototype-v42-b5-continuous-140",
  rulesVersion: "v4-engagement-continuous-frontage-1",
  rules: { ...recoveryConfiguration.rules,
    dynamicFrontage: { ...recoveryConfiguration.rules.dynamicFrontage!, continuousSupport: true },
  },
});
export const rejoinConfiguration = snapshotBattleConfiguration({
  ...continuousFrontageConfiguration,
  version: "prototype-v42-b51-rejoin-140",
  rulesVersion: "v4-engagement-local-rejoin-1",
  rules: { ...continuousFrontageConfiguration.rules,
    dynamicFrontage: { ...continuousFrontageConfiguration.rules.dynamicFrontage!,
      rejoin: { searchRadii: 24, maxLegs: 4, detourSeconds: .5 } },
  },
});
export const meleeArchitectureConfiguration = snapshotBattleConfiguration({
  ...rejoinConfiguration,
  version: "prototype-v42-c0-melee-140",
  rulesVersion: "v4-engagement-melee-strategies-1",
  rules: { ...rejoinConfiguration.rules, meleeBehaviors: {} },
});
export const meleeTrialConfiguration = snapshotBattleConfiguration({
  ...meleeArchitectureConfiguration,
  version: "prototype-v42-c1-melee-140",
  rulesVersion: "v4-engagement-melee-trial-1",
  rules: { ...meleeArchitectureConfiguration.rules, meleeBehaviors: prototypeMeleeBehaviors },
});
export const archerTrialConfiguration = snapshotBattleConfiguration({
  ...meleeTrialConfiguration,
  version: "prototype-v42-c2-archer-140",
  rulesVersion: "v4-engagement-archer-trial-1",
  rules: { ...meleeTrialConfiguration.rules, rangedLine: { approachRadii: 2.4 } },
});
export const cavalryTrialConfiguration = snapshotBattleConfiguration({
  ...archerTrialConfiguration,
  version: "prototype-v42-c3-cavalry-140",
  rulesVersion: "v4-engagement-cavalry-trial-1",
  rules: { ...archerTrialConfiguration.rules,
    cavalryTrial: { speedGain: .18, detourRatio: 1.55, laneMargin: 11, stallSeconds: 1.8, contactMargin: 2.8 },
  },
});
export const coordinatedArchers = snapshotBattleConfiguration({
  ...archerTrialConfiguration,
  version: "prototype-v42-c21-line-140",
  rulesVersion: "v4-engagement-archer-line-1",
  rules: { ...archerTrialConfiguration.rules, rangedLine: { ...archerTrialConfiguration.rules.rangedLine!, coordinated: true } },
});
export const rampArchers = snapshotBattleConfiguration({
  ...coordinatedArchers, version: "prototype-v42-c22-ramp-140",
  rulesVersion: "v4-engagement-ramp-1",
  rules: { ...coordinatedArchers.rules, rampAssault: true },
});
export const slopeArchers = snapshotBattleConfiguration({
  ...rampArchers, version: "prototype-v42-c23-slope-140",
  rulesVersion: "v4-engagement-archer-slope-1",
  rules: { ...rampArchers.rules, highlands: { ...rampArchers.rules.highlands, "single-front": frontPlateau } },
});
export const mountedContact = snapshotBattleConfiguration({
  ...slopeArchers, version: "prototype-v42-c31-handoff-140",
  rulesVersion: "v4-engagement-mounted-contact-1",
  rules: { ...slopeArchers.rules, cavalryTrial: { ...cavalryTrialConfiguration.rules.cavalryTrial!, handoff: "contact" } },
});
export const mountedRejoin = snapshotBattleConfiguration({
  ...mountedContact, version: "prototype-v42-c32-rejoin-140",
  rulesVersion: "v4-engagement-mounted-rejoin-1",
  rules: { ...mountedContact.rules, cavalryTrial: { ...mountedContact.rules.cavalryTrial!, handoff: "rejoin" } },
});
export const terrainMarchTrial = snapshotBattleConfiguration({
  ...mountedRejoin, version: "prototype-v42-formation-terrain-140",
  rulesVersion: "v4-engagement-formation-terrain-1",
  rules: { ...mountedRejoin.rules, terrainMarch: true },
});
export const wedgeTrial = snapshotBattleConfiguration({
  ...terrainMarchTrial, version: "prototype-v42-wedge-140",
  rulesVersion: "v4-engagement-wedge-1",
  rules: { ...terrainMarchTrial.rules, cavalryTrial: { ...mountedRejoin.rules.cavalryTrial!, wedge: true } },
});
export const impactLineTrial = snapshotBattleConfiguration({
  ...wedgeTrial, version:"prototype-v42-impact-line-140",
  rulesVersion:"v4-engagement-impact-line-1",
  rules:{...wedgeTrial.rules,cavalryTrial:{...wedgeTrial.rules.cavalryTrial!,impactLine:true}},
});
export const tacticsTrial = snapshotBattleConfiguration({
  ...impactLineTrial, version:"prototype-v42-tactics-140",
  rulesVersion:"v4-engagement-tactics-1",
  rules:{...impactLineTrial.rules,highlandBowReengage:true},
});
export const bowAscentTrial = snapshotBattleConfiguration({
  ...tacticsTrial, version:"prototype-v42-bow-ascent-140",
  rulesVersion:"v4-engagement-bow-ascent-1",
  rules:{...tacticsTrial.rules,highlandBowAscent:true},
});
export const mountedMeleeTrial = snapshotBattleConfiguration({
  ...bowAscentTrial, version: "prototype-v42-mounted-melee-140",
  rulesVersion: "v4-engagement-mounted-melee-1",
  rules: { ...bowAscentTrial.rules, cavalryTrial: { ...bowAscentTrial.rules.cavalryTrial!, individualMelee: true } },
});
export const mountedEnvelopeTrial = snapshotBattleConfiguration({
  ...mountedMeleeTrial, version: "prototype-v42-mounted-envelope-140",
  rulesVersion: "v4-engagement-mounted-envelope-1",
  rules: { ...mountedMeleeTrial.rules, cavalryTrial: { ...mountedMeleeTrial.rules.cavalryTrial!, conditionalLine: true } },
});
export const mountedFootprintTrial = snapshotBattleConfiguration({
  ...mountedEnvelopeTrial, version: "prototype-v42-mounted-footprint-140",
  rulesVersion: "v4-engagement-mounted-footprint-1",
  rules: { ...mountedEnvelopeTrial.rules, cavalryTrial: {
    ...mountedEnvelopeTrial.rules.cavalryTrial!, infantryFriendlyFootprint: true,
  } },
});
export const mountedRoutingTrial = snapshotBattleConfiguration({
  ...mountedFootprintTrial, version: "prototype-v42-mounted-routing-140",
  rulesVersion: "v4-engagement-mounted-routing-1",
  rules: { ...mountedFootprintTrial.rules, cavalryTrial: {
    ...mountedFootprintTrial.rules.cavalryTrial!, approachPassageQueue: true, stableMeleeRoute: true,
  } },
});
