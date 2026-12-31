import type { UnitKind, UnitStats } from "../../battle-core/domain";
import { mountedContact, mountedRejoin, slopeArchers, terrainMarchTrial, wedgeTrial, impactLineTrial, tacticsTrial, bowAscentTrial, mountedMeleeTrial, mountedEnvelopeTrial, mountedFootprintTrial, mountedRoutingTrial } from "../battle/runtime";
import { formationBridgeConfigurations } from "./formation-bridges";
import { v43UnitTrial, v43BowTrial, v43BridgeConfigurations } from "./v43-configurations";
import { step0902Variants, step0902CoverTrial, step0902RanksTrial, step0902PreviewTrial, step0902SlotsTrial, step0902BowTrial, step0902SpearTrial, step0902FocusTrial, step0902HandoffTrial, step0902RoutesTrial, step0902ContinuityTrial, step0902RecoveryTrial, step0902TransitTrial, step0902StrikeTrial, step0902ApproachTrial, step0902RunupTrial, step0902TurnTrial, step0902ReentryTrial, step0811CourseTrial, step0811CoordTrial, step0811HGTrial, step0811HFTrial, step0811HHTrial, step0811HETrial, step0811HDTrial, step0811HCTrial, step0811HBTrial, step0811GTrial, step0811FContactTrial, step0811FFastTrial, step0811FTrial, step0811ETrial, step0811CTrial, step0810HTrial, step0810GTrial, step0810FTrial, step0810ETrial, step0810DTrial, step0810CTrial, step0810BTrial, step089Trial, step088Trial, step087Trial, step086Trial, step08Trial, soldierAIProfiles, v43TacticsTrial, v43B1Trial, v43B1BearingTrial } from "./v43-tactics";
import type { ArmyBattleConfiguration, BattlePolicies } from "../battle/contracts";
import { activeFrontlineConfiguration, combatQualityConfiguration, defaultBattleConfiguration, engagementExperimentConfiguration, firstEngagementConfiguration, firstMovementConfiguration, foundationBattleConfiguration, frontlineConfiguration, pressureComparisonConfiguration, pressurePlaytestConfiguration, secondMovementConfiguration, snapshotBattleConfiguration } from "../battle/runtime";
import { contactWrapConfiguration, fasterRegimentTrial, regimentFlankConfiguration, regimentFlankFastConfiguration, twoRankComparisonConfiguration, twoRankPlaytestConfiguration } from "../battle/runtime";
import { regimentSupportConfiguration, regimentSupportFastConfiguration, regimentTacticsConfiguration, regimentTacticsFastConfiguration } from "../battle/runtime";
import { b4CadenceTrial, compactCadenceConfiguration, compactContactConfiguration, independentCommandConfiguration } from "../battle/runtime";
import { sharedFrontageConfiguration, sharedFrontageFastConfiguration } from "../battle/runtime";
import { archerTrialConfiguration, bearingConfiguration, cavalryTrialConfiguration, coordinatedArchers, continuousFrontageConfiguration, meleeArchitectureConfiguration, meleeTrialConfiguration, rampArchers, recoveryConfiguration, rejoinConfiguration } from "../battle/runtime";
import { coreUnitKind } from "../progression";

interface SandboxConfiguration {
  readonly configuration: ArmyBattleConfiguration;
  readonly policies: BattlePolicies;
  readonly strategyVersion: string;
}

function withProfiles(change: (stats: Readonly<UnitStats>, kind: UnitKind) => Readonly<UnitStats>) {
  const { rules } = foundationBattleConfiguration;
  return Object.fromEntries(
    (Object.keys(rules.unitProfiles) as UnitKind[]).map(kind => [
      kind, change(rules.unitProfiles[kind], kind),
    ]),
  ) as Record<UnitKind, Readonly<UnitStats>>;
}

const basic: BattlePolicies = Object.freeze<BattlePolicies>({
  stopOnElimination: true, // Debug scenes only; this is not a production outcome policy.
  unitProfile: (formation, _role, _side, stats) => ({
    stats: stats ?? foundationBattleConfiguration.rules.unitProfiles[coreUnitKind(formation.kind)],
    basePower: 1,
  }),
});

const frozenTime = snapshotBattleConfiguration({
  ...foundationBattleConfiguration,
  version: "prototype-time-limit-v1",
  rules: { ...foundationBattleConfiguration.rules, unitProfiles: withProfiles(stats => ({ ...stats, speed: 0, range: 0 })) },
});
const probe = snapshotBattleConfiguration({
  ...foundationBattleConfiguration,
  version: "prototype-seed-probe-v1",
  skills: { probe: { label: "Seeded diagnostic marker (no combat effect)" } },
  rules: {
    ...foundationBattleConfiguration.rules,
    unitProfiles: withProfiles((stats, kind) => kind === "infantry" ? { ...stats, hp: stats.hp + 8 } : stats),
  },
});
const frontlineLoss = snapshotBattleConfiguration({ ...frontlineConfiguration, version: "prototype-v42-frontline-loss-v1" });
export const qualityLossConfiguration = snapshotBattleConfiguration({
  ...combatQualityConfiguration, version: "prototype-v42-quality-loss-v2",
});

export const twoRankShowcaseConfigurations = {
  baseline: snapshotBattleConfiguration({ ...pressurePlaytestConfiguration, version: "prototype-v42-showcase-pressure" }),
  equal: snapshotBattleConfiguration({ ...twoRankComparisonConfiguration, version: "prototype-v42-showcase-two-rank-equal" }),
  play: snapshotBattleConfiguration({ ...twoRankPlaytestConfiguration, version: "prototype-v42-showcase-two-rank-play" }),
};
export const contactWrapShowcaseConfiguration = snapshotBattleConfiguration({
  ...contactWrapConfiguration,
  version: "prototype-v42-showcase-contact-wrap",
});
export const regimentFlankShowcase = snapshotBattleConfiguration({
  ...regimentFlankConfiguration, version: "prototype-v42-regiment-flanks-1-showcase",
});
export const regimentFlankFastShowcase = fasterRegimentTrial(regimentFlankShowcase);
export const regimentSupportShowcase = snapshotBattleConfiguration({
  ...regimentSupportConfiguration, version: "prototype-v42-regiment-support-1-showcase",
});
export const regimentSupportFastShowcase = fasterRegimentTrial(regimentSupportShowcase);
export const regimentTacticsShowcase = snapshotBattleConfiguration({
  ...regimentTacticsConfiguration, version: "prototype-v42-regiment-tactics-1-showcase",
});
export const regimentTacticsFastShowcase = fasterRegimentTrial(regimentTacticsShowcase);
export const contactWrapFastConfiguration = fasterRegimentTrial(contactWrapConfiguration);
export const contactWrapFastShowcase = fasterRegimentTrial(contactWrapShowcaseConfiguration);
export const compactContactShowcase = snapshotBattleConfiguration({
  ...compactContactConfiguration, version: compactContactConfiguration.version + "-showcase",
});
export const compactCadenceShowcase = b4CadenceTrial(compactContactShowcase);
export const independentCommandShowcase = snapshotBattleConfiguration({
  ...independentCommandConfiguration, version: independentCommandConfiguration.version + "-showcase",
});
export const sharedFrontageShowcase = snapshotBattleConfiguration({
  ...sharedFrontageConfiguration, version: sharedFrontageConfiguration.version + "-showcase",
});
export const sharedFrontageFastShowcase = b4CadenceTrial(sharedFrontageShowcase);
export const bearingShowcase = snapshotBattleConfiguration({
  ...bearingConfiguration, version: bearingConfiguration.version + "-showcase",
});
export const recoveryShowcase = snapshotBattleConfiguration({
  ...recoveryConfiguration, version: recoveryConfiguration.version + "-showcase",
});
export const continuousFrontageShowcase = snapshotBattleConfiguration({
  ...continuousFrontageConfiguration, version: continuousFrontageConfiguration.version + "-showcase",
});
export const rejoinShowcase = snapshotBattleConfiguration({
  ...rejoinConfiguration, version: rejoinConfiguration.version + "-showcase",
});
export const mountedRoutingShowcase = snapshotBattleConfiguration({
  ...mountedRoutingTrial, version: mountedRoutingTrial.version + "-showcase",
});
export function eliteTrialConfiguration(configuration: ArmyBattleConfiguration): ArmyBattleConfiguration {
  return snapshotBattleConfiguration({ ...configuration, version: configuration.version + "-elite" });
}
// The 25:75 fixture only. Apply the same asymmetric profile to all three variants.
const showcase: BattlePolicies = {
  ...basic,
  unitProfile: (formation, role, side, stats) => {
    const profile = basic.unitProfile(formation, role, side, stats);
    return { ...profile, stats: {
      ...profile.stats,
      hp: profile.stats.hp * (side === 0 ? 1.55 : .57),
      damage: profile.stats.damage * (side === 0 ? 1.32 : .64),
    } };
  },
};
const eliteTrial: BattlePolicies = {
  ...basic,
  unitProfile: (formation, role, side, stats) => {
    const profile = basic.unitProfile(formation, role, side, stats);
    if (side !== 0 || formation.id !== "line-0") return profile;
    return { ...profile, stats: { ...profile.stats, hp: profile.stats.hp * 1.55, damage: profile.stats.damage * 1.32 } };
  },
};

const entries: readonly SandboxConfiguration[] = [
  {configuration:v43TacticsTrial,policies:basic,strategyVersion:"v43-role-tactics-v1"},
  ...[...soldierAIProfiles, ...Object.values(step0902Variants), step08Trial, step0902CoverTrial, step0902RanksTrial, step0902PreviewTrial, step0902SlotsTrial, step0902BowTrial, step0902SpearTrial, step0902FocusTrial, step0902HandoffTrial, step0902RoutesTrial, step0902ContinuityTrial, step0902RecoveryTrial, step0902TransitTrial, step0902StrikeTrial, step0902ApproachTrial, step0902RunupTrial, step0902TurnTrial, step0902ReentryTrial, step0811CourseTrial, step0811CoordTrial, step0811HGTrial, step0811HFTrial, step0811HHTrial, step0811HETrial, step0811HDTrial, step0811HCTrial, step0811HBTrial, step0811GTrial, step0811FContactTrial, step0811FFastTrial, step0811FTrial, step0811ETrial, step0811CTrial, step0810HTrial, step0810GTrial, step0810FTrial, step0810ETrial, step0810DTrial, step0810CTrial, step0810BTrial, step089Trial, step088Trial, step087Trial, step086Trial].map(configuration => ({configuration, policies:basic, strategyVersion:configuration.version})),
  {configuration:v43B1Trial,policies:basic,strategyVersion:"v43-role-tactics-b1-v1"},
  {configuration:v43B1BearingTrial,policies:basic,strategyVersion:"v43-role-tactics-b1-bearing-v1"},
  ...[v43UnitTrial,v43BowTrial,...v43BridgeConfigurations].map(configuration=>({configuration,policies:basic,strategyVersion:"v43-units-playtest-v1"})),
  { configuration: foundationBattleConfiguration, policies: basic, strategyVersion: "debug-basic-v1" },
  { configuration: firstMovementConfiguration, policies: basic, strategyVersion: "debug-basic-v1" },
  { configuration: secondMovementConfiguration, policies: basic, strategyVersion: "debug-basic-v1" },
  { configuration: defaultBattleConfiguration, policies: basic, strategyVersion: "debug-basic-v1" },
  { configuration: firstEngagementConfiguration, policies: basic, strategyVersion: "debug-basic-v1" },
  { configuration: frontlineConfiguration, policies: basic, strategyVersion: "debug-basic-v1" },
  { configuration: combatQualityConfiguration, policies: basic, strategyVersion: "debug-basic-v1" },
  { configuration: activeFrontlineConfiguration, policies: basic, strategyVersion: "debug-basic-v1" },
  { configuration: engagementExperimentConfiguration, policies: basic, strategyVersion: "debug-basic-v1" },
  { configuration: pressureComparisonConfiguration, policies: basic, strategyVersion: "debug-basic-v1" },
  { configuration: pressurePlaytestConfiguration, policies: basic, strategyVersion: "debug-basic-v1" },
  { configuration: twoRankComparisonConfiguration, policies: basic, strategyVersion: "debug-basic-v1" },
  { configuration: twoRankPlaytestConfiguration, policies: basic, strategyVersion: "debug-basic-v1" },
  { configuration: contactWrapConfiguration, policies: basic, strategyVersion: "debug-basic-v1" },
  ...[regimentFlankConfiguration, regimentFlankFastConfiguration, regimentSupportConfiguration, regimentSupportFastConfiguration,
    regimentTacticsConfiguration, regimentTacticsFastConfiguration, contactWrapFastConfiguration,
    compactContactConfiguration, compactCadenceConfiguration, independentCommandConfiguration,
    sharedFrontageConfiguration, sharedFrontageFastConfiguration, bearingConfiguration, recoveryConfiguration,
    continuousFrontageConfiguration, rejoinConfiguration, meleeArchitectureConfiguration, meleeTrialConfiguration, archerTrialConfiguration,
    cavalryTrialConfiguration, coordinatedArchers, rampArchers, slopeArchers, mountedContact, mountedRejoin, terrainMarchTrial,
    wedgeTrial, impactLineTrial, tacticsTrial, bowAscentTrial, mountedMeleeTrial, mountedEnvelopeTrial, mountedFootprintTrial,
    mountedRoutingTrial, ...formationBridgeConfigurations].map(configuration =>
    ({ configuration, policies: basic, strategyVersion: "debug-basic-v1" })),
  ...[...Object.values(twoRankShowcaseConfigurations), contactWrapShowcaseConfiguration, regimentFlankShowcase, regimentFlankFastShowcase,
    regimentSupportShowcase, regimentSupportFastShowcase, regimentTacticsShowcase, regimentTacticsFastShowcase,
    contactWrapFastShowcase, compactContactShowcase, compactCadenceShowcase, independentCommandShowcase,
    sharedFrontageShowcase, sharedFrontageFastShowcase, bearingShowcase, recoveryShowcase, continuousFrontageShowcase, rejoinShowcase, mountedRoutingShowcase].map(configuration => ({
    configuration, policies: showcase, strategyVersion: "debug-two-rank-25v75-v1",
  })),
  ...[regimentTacticsConfiguration, compactContactConfiguration, compactCadenceConfiguration, independentCommandConfiguration,
    sharedFrontageConfiguration, sharedFrontageFastConfiguration, bearingConfiguration, recoveryConfiguration,
    continuousFrontageConfiguration, rejoinConfiguration].map(configuration => ({
    configuration: eliteTrialConfiguration(configuration), policies: eliteTrial, strategyVersion: "debug-b4-left-elite-v1",
  })),
  { configuration: frontlineLoss, strategyVersion: "debug-frontline-loss-v1", policies: {
    ...basic, unitProfile: (formation, role, side, stats) => {
      const profile = basic.unitProfile(formation, role, side, stats);
      return { ...profile, stats: { ...profile.stats, damage: side === 1 ? profile.stats.damage * 1.4 : profile.stats.damage } };
    },
  } },
  { configuration: qualityLossConfiguration, strategyVersion: "debug-frontline-loss-v1", policies: {
    ...basic, unitProfile: (formation, role, side, stats) => {
      const profile = basic.unitProfile(formation, role, side, stats);
      return { ...profile, stats: { ...profile.stats, damage: side === 1 ? profile.stats.damage * 1.4 : profile.stats.damage } };
    },
  } },
  {
    configuration: frozenTime,
    strategyVersion: "debug-stationary-v1",
    policies: Object.freeze<BattlePolicies>({
      ...basic, unitProfile: (formation, _role, _side, stats) => ({
        stats: stats ?? frozenTime.rules.unitProfiles[coreUnitKind(formation.kind)], basePower: 1,
      }),
    }),
  },
  {
    configuration: probe,
    strategyVersion: "debug-seed-probe-v1",
    policies: Object.freeze<BattlePolicies>({
      ...basic,
      remainingUnitPower: ({ basePower }) => basePower,
      requestArmySkill: (order, view, { nextUint32 }) => {
        const opponents = view.store.units.filter(u => u.hp > 0 && u.armyId !== order.armyId);
        if (!opponents.length) return false;
        // Deliberately exercise randomness in event data, not combat rules.
        return { hitIds: [opponents[nextUint32() % opponents.length].id] };
      },
    }),
  },
];

const configurations = new Map(entries.map(entry => [entry.configuration.version, Object.freeze(entry)]));

export function sandboxConfiguration(version: string, rulesVersion: string): SandboxConfiguration {
  const choice = configurations.get(version);
  if (!choice) throw new Error(`Unsupported configuration version: ${version}`);
  if (choice.configuration.rulesVersion !== rulesVersion)
    throw new Error(`Unsupported rules version for ${version}: ${rulesVersion}`);
  return choice;
}
