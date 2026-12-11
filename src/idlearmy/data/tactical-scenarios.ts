import type { BattleScenario } from "../battle/scenario";
import { contactWrapConfiguration, regimentTacticsConfiguration, regimentTacticsFastConfiguration } from "../battle/runtime";
import { contactWrapScenario } from "./contact-wrap-scenarios";
import { contactWrapFastConfiguration, contactWrapFastShowcase, contactWrapShowcaseConfiguration,
  regimentTacticsFastShowcase, regimentTacticsShowcase } from "./sandbox-configurations";
import { infantryArmy, supportScenario, withBattleRules } from "./support-scenarios";

export const deployments = {
  concentrated: "集中突破", balanced: "平均部署", wings: "雙翼包圍", depth: "前後縱深",
} as const;
export type DeploymentComparison = keyof typeof deployments;
export const tacticLabels = {
  A: "單方陣對戰", E: "25 強兵對 75 弱兵", reinforce: "多方陣突破及支援",
  layout: "不同布陣對照", narrow: "狹窄地形",
} as const;
export type TacticCase = keyof typeof tacticLabels;
type Variant = "latest" | "baseline";
export type TacticPreset = `tactic:${TacticCase}:${DeploymentComparison}:${Variant}:${"normal" | "fast"}`;
const layouts = Object.keys(deployments) as DeploymentComparison[];
export const tacticPresets = Object.fromEntries(Object.entries(tacticLabels).flatMap(([key, label]) =>
  (key === "layout" ? layouts : ["balanced" as const]).flatMap(layout =>
    (["latest", "baseline"] as const).flatMap(version => (["normal", "fast"] as const).map(speed =>
      [`tactic:${key}:${layout}:${version}:${speed}`, `B.3｜${label}${key === "layout" ? `・${deployments[layout]}` : ""}・${version}/${speed}`],
    ))))) as Record<TacticPreset, string>;

export function tacticalScenario(key: TacticCase, version: Variant = "latest", fast = false,
  layout: DeploymentComparison = "balanced"): BattleScenario {
  const base = key === "reinforce" ? supportScenario("breakthrough") : contactWrapScenario(key === "E" ? "E" : "A");
  const placements = {
    concentrated: [[328, 620, 20], [414, 620, 20], [500, 667, 20]],
    balanced: [[344, 620, 20], [480, 620, 20], [616, 620, 20]],
    wings: [[289, 585, 20], [480, 664, 20], [671, 585, 20]],
    depth: [[480, 599, 20], [480, 676, 20], [480, 753, 20]],
  } as const;
  const input: BattleScenario = key === "layout" ? { ...base, armies: [
    infantryArmy("blue", placements[layout]), infantryArmy("red", [[344, 464, 20], [480, 464, 20], [616, 464, 20]]),
  ] } : key === "narrow" ? { ...base, scene: { terrain: "bridge" }, commands: [{
    type: "testBlockers", tick: 0, obstacles: [
      { x: 395, y: 485, width: 48, height: 150 }, { x: 517, y: 485, width: 48, height: 150 },
    ],
  }], armies: [infantryArmy("blue", [[480, 737, 20], [480, 813, 20]]),
    infantryArmy("red", [[480, 380, 20], [480, 305, 20]])] } : base;
  const configuration = key === "E" ? (version === "latest" ?
    (fast ? regimentTacticsFastShowcase : regimentTacticsShowcase) :
    (fast ? contactWrapFastShowcase : contactWrapShowcaseConfiguration)) :
    version === "latest" ? (fast ? regimentTacticsFastConfiguration : regimentTacticsConfiguration) :
      (fast ? contactWrapFastConfiguration : contactWrapConfiguration);
  return withBattleRules(input, configuration);
}

export function tacticPreset(preset: TacticPreset) {
  const [, key, layout, version, pace] = preset.split(":");
  return tacticalScenario(key as TacticCase, version as Variant, pace === "fast", layout as DeploymentComparison);
}
