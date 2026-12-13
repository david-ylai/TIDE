import type { ArmyBattleSetup } from "../battle/contracts";
import { scenarioSetup, type BattleScenario } from "../battle/scenario";
import { defaultBattleConfiguration, firstEngagementConfiguration, firstMovementConfiguration, foundationBattleConfiguration, secondMovementConfiguration } from "../battle/runtime";
import { initialFormation } from "../progression";
import { frontlineScenarios, frontlineScenario } from "./frontline-scenarios";
import { qualityScenario, qualityScenarios } from "./combat-quality-scenarios";
import { frontagePreset, frontagePresets, type FrontagePreset } from "./frontage-scenarios";
import { experimentPreset, experimentPresets, pressurePreset, pressurePresets, type ExperimentPreset, type PressurePreset } from "./engagement-experiment-scenarios";
import { twoRankPreset, twoRankPresets, type TwoRankPreset } from "./two-rank-scenarios";
import { wrapPreset, wrapPresets, type WrapPreset } from "./contact-wrap-scenarios";
import { regimentPreset, regimentPresets, type RegimentPreset } from "./regiment-scenarios";
import { supportPreset, supportPresets, type SupportPreset } from "./support-scenarios";
import { tacticPreset, tacticPresets, type TacticPreset } from "./tactical-scenarios";
import { b4Preset, b4Presets, type B4Preset } from "./b4-scenarios";
import { b5Preset, b5Presets, rejoinPreset, rejoinPresets, type B5Preset, type RejoinPreset } from "./b5-scenarios";
import { meleePreset, meleePresets, type MeleePreset } from "./c1-scenarios";
import { archerPreset, archerPresets, type ArcherPreset } from "./c2-scenarios";
import { cavalryPreset, cavalryPresets, type CavalryPreset } from "./c3-scenarios";
import { terrainPreset, terrainPresets, type TerrainPreset } from "./terrain-review-scenarios";
import { tacticReviewPreset, tacticsPresets, type TacticsPreset } from "./tactics-review";
import { bowReviewPreset, bowPresets, type BowPreset } from "./bow-review-scenarios";
import { mountedReviewPreset, mountedPresets, type MountedPreset } from "./mounted-review";
import { bridgePreset, bridgePresets, type BridgePreset } from "./bridge-review";
import { phaseDPreset, phaseDPresets, type PhaseDPreset } from "./phase-d-scenes";
import { unitPreset, unitPresets, type UnitPreset } from "./v43-review";
import { tacticalPreset, tacticalPresets, type TacticalPreset } from "./v43-tactics-review";
import { b1Preset, b1Presets, type B1Preset } from "./v43-b1-review";

export type SandboxScenario = "contact" | "timeLimit" | "seedProbe" | "movement" | "traversal" | "passage" | "engagement" |
  keyof typeof frontlineScenarios | keyof typeof qualityScenarios | FrontagePreset | ExperimentPreset | PressurePreset |
  TwoRankPreset | WrapPreset | RegimentPreset | SupportPreset | TacticPreset | B4Preset | B5Preset | RejoinPreset | MeleePreset |
  ArcherPreset | CavalryPreset | TerrainPreset | TacticsPreset | BowPreset | MountedPreset | BridgePreset | PhaseDPreset | UnitPreset | TacticalPreset | B1Preset;

export const sandboxScenarios: Record<SandboxScenario, string> = {
  contact: "小規模接戰",
  timeLimit: "120 秒戰力判定",
  seedProbe: "種子事件測試",
  movement: "V4.1 方陣行軍",
  traversal: "V4.1 橋梁行軍",
  passage: "V4.1 窄橋編隊",
  engagement: "V4.2 單兵接戰",
  ...frontlineScenarios,
  ...qualityScenarios,
  ...frontagePresets,
  ...experimentPresets,
  ...pressurePresets,
  ...twoRankPresets,
  ...wrapPresets,
  ...regimentPresets,
  ...supportPresets,
  ...tacticPresets,
  ...cavalryPresets,
  ...archerPresets,
  ...terrainPresets,
  ...tacticsPresets,
  ...bowPresets,
  ...mountedPresets,
  ...bridgePresets,
  ...phaseDPresets,
  ...unitPresets,
  ...tacticalPresets,
  ...b1Presets,
  ...meleePresets,
  ...rejoinPresets,
  ...b5Presets,
  ...b4Presets,
};

/** Temporary debug profiles, not V4 unit balance or a production power formula. */
export function sandboxScenario(scenario: SandboxScenario): BattleScenario {
  if (Object.hasOwn(b1Presets, scenario)) return b1Preset(scenario as B1Preset);
  if (Object.hasOwn(tacticalPresets, scenario)) return tacticalPreset(scenario as TacticalPreset);
  if (Object.hasOwn(unitPresets, scenario)) return unitPreset(scenario as UnitPreset);
  if (Object.hasOwn(phaseDPresets, scenario)) return phaseDPreset(scenario as PhaseDPreset);
  if (Object.hasOwn(bridgePresets, scenario)) return bridgePreset(scenario as BridgePreset);
  if (Object.hasOwn(mountedPresets, scenario)) return mountedReviewPreset(scenario as MountedPreset);
  if (Object.hasOwn(bowPresets, scenario)) return bowReviewPreset(scenario as BowPreset);
  if (Object.hasOwn(tacticsPresets, scenario)) return tacticReviewPreset(scenario as TacticsPreset);
  if (Object.hasOwn(terrainPresets, scenario)) return terrainPreset(scenario as TerrainPreset);
  if (Object.hasOwn(cavalryPresets, scenario)) return cavalryPreset(scenario as CavalryPreset);
  if (Object.hasOwn(archerPresets, scenario)) return archerPreset(scenario as ArcherPreset);
  if (Object.hasOwn(meleePresets, scenario)) return meleePreset(scenario as MeleePreset);
  if (Object.hasOwn(rejoinPresets, scenario)) return rejoinPreset(scenario as RejoinPreset);
  if (Object.hasOwn(b5Presets, scenario)) return b5Preset(scenario as B5Preset);
  if (Object.hasOwn(b4Presets, scenario)) return b4Preset(scenario as B4Preset);
  if (Object.hasOwn(tacticPresets, scenario)) return tacticPreset(scenario as TacticPreset);
  if (Object.hasOwn(supportPresets, scenario)) return supportPreset(scenario as SupportPreset);
  if (Object.hasOwn(regimentPresets, scenario)) return regimentPreset(scenario as RegimentPreset);
  if (Object.hasOwn(wrapPresets, scenario)) return wrapPreset(scenario as WrapPreset);
  if (Object.hasOwn(twoRankPresets, scenario)) return twoRankPreset(scenario as TwoRankPreset);
  if (Object.hasOwn(pressurePresets, scenario)) return pressurePreset(scenario as PressurePreset);
  if (Object.hasOwn(experimentPresets, scenario)) return experimentPreset(scenario as ExperimentPreset);
  if (Object.hasOwn(frontagePresets, scenario)) return frontagePreset(scenario as FrontagePreset);
  if (Object.hasOwn(qualityScenarios, scenario)) return qualityScenario(scenario as keyof typeof qualityScenarios);
  if (Object.hasOwn(frontlineScenarios, scenario)) return frontlineScenario(scenario as keyof typeof frontlineScenarios);
  const timeout = scenario === "timeLimit";
  const probe = scenario === "seedProbe";
  const movement = scenario === "movement";
  const traversal = scenario === "traversal";
  const passage = scenario === "passage";
  const base = scenario === "engagement" ? firstEngagementConfiguration : passage ? defaultBattleConfiguration : traversal ? secondMovementConfiguration :
    movement ? firstMovementConfiguration : foundationBattleConfiguration;
  return {
    schemaVersion: 1,
    configurationVersion: timeout ? "prototype-time-limit-v1" :
      probe ? "prototype-seed-probe-v1" : base.version,
    rulesVersion: base.rulesVersion,
    seed: probe ? 42 : 0,
    ...(probe ? {
      commands: [0, 7, 7, 18, 30].map(tick => ({
        tick, type: "skill" as const, armyId: "blue", skillId: "probe",
      })),
    } : {}),
    ...(passage ? { commands: [{ type: "testBlockers" as const, tick: 0, obstacles: [
      { x: 395, y: 485, width: 74, height: 150 }, { x: 491, y: 485, width: 74, height: 150 },
    ] }] } : {}),
    scene: { terrain: traversal || passage ? "bridge" : "plains" },
    armies: [
      {
        progress: {
          id: "blue",
          formations: [
            initialFormation("line", "infantry"),
            initialFormation("support", "archer"),
          ],
        },
        positions: {
          line: { x: traversal ? 398 : 480, y: movement || traversal || passage ? 830 : 650 },
          support: { x: 480, y: movement || traversal || passage ? 955 : 775 },
        },
      },
      {
        progress: {
          id: "red",
          formations: timeout
            ? [initialFormation("line", "infantry")]
            : [
                initialFormation("line", "spearman"),
                initialFormation("support", "archer"),
              ],
        },
        positions: {
          line: { x: traversal ? 570 : 475, y: movement || traversal || passage ? 345 : 445 },
          ...(timeout ? {} : { support: { x: 525, y: movement ? 245 : 345 } }),
        },
      },
    ],
  };
}

// Headless unit tests may further adjust a preset's typed setup.
export function sandboxSetup(scenario: SandboxScenario): ArmyBattleSetup {
  return scenarioSetup(sandboxScenario(scenario));
}
