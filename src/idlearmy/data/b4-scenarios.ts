import { compactCadenceConfiguration, compactContactConfiguration, independentCommandConfiguration,
  regimentTacticsConfiguration, sharedFrontageConfiguration, sharedFrontageFastConfiguration } from "../battle/runtime";
import { compactCadenceShowcase, compactContactShowcase, eliteTrialConfiguration, independentCommandShowcase,
  regimentTacticsShowcase, sharedFrontageShowcase, sharedFrontageFastShowcase } from "./sandbox-configurations";
import { infantryArmy, withBattleRules } from "./support-scenarios";
import { tacticalScenario, type TacticCase } from "./tactical-scenarios";

export type B4Case = Exclude<TacticCase, "layout"> | "officer" | "elite";
export type B4Variant = "b3" | "density" | "cadence" | "command" | "shared" | "play";
const configurations = {
  b3: [regimentTacticsConfiguration, regimentTacticsShowcase],
  density: [compactContactConfiguration, compactContactShowcase],
  cadence: [compactCadenceConfiguration, compactCadenceShowcase],
  command: [independentCommandConfiguration, independentCommandShowcase],
  shared: [sharedFrontageConfiguration, sharedFrontageShowcase],
  play: [sharedFrontageFastConfiguration, sharedFrontageFastShowcase],
};
const labels: Record<B4Case, string> = {
  A: "單方陣對戰", E: "25 強兵對 75 弱兵", reinforce: "原始多方陣突破及支援",
  elite: "精銳方陣連續突破", officer: "士官死亡測試", narrow: "窄橋回歸",
};
const variantLabels: Record<B4Variant, string> = {
  b3: "B.3 原攻速", density: "僅碰撞與站位", cadence: "碰撞＋140% 攻速",
  command: "士官獨立・原攻速", shared: "共享戰區・原攻速", play: "B.4 完整・140% 攻速",
};
export type B4Preset = `b4:${B4Case}:${B4Variant}`;
export const b4Presets = Object.fromEntries(Object.entries(labels).flatMap(([key, label]) =>
  Object.entries(variantLabels).map(([variant, name]) => [`b4:${key}:${variant}`, `${name}｜${label}`]))) as Record<B4Preset, string>;
export function b4Preset(preset: B4Preset) {
  const [, key, variant] = preset.split(":");
  return b4Scenario(key as B4Case, variant as B4Variant);
}

export function b4Scenario(key: B4Case, variant: B4Variant) {
  const scene = tacticalScenario(key === "officer" || key === "elite" ? "reinforce" : key);
  const base = key === "elite" ? { ...scene, armies: [
    infantryArmy("blue", [[365, 605, 25], [473, 605, 15], [581, 605, 15]]),
    infantryArmy("red", [[365, 468, 15], [473, 468, 25], [581, 468, 25]]),
  ] as const } : key !== "officer" ? scene : { ...scene, commands: [{
    type: "officerDown" as const, tick: 65, armyId: scene.armies[0].progress.id,
    formationId: scene.armies[0].progress.formations[0].id, expectedAccepted: true,
  }] };
  const config = configurations[variant][key === "E" ? 1 : 0];
  return withBattleRules(base, key === "elite" ? eliteTrialConfiguration(config) : config);
}
