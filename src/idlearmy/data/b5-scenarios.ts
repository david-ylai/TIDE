import { bearingConfiguration, continuousFrontageConfiguration, recoveryConfiguration, rejoinConfiguration } from "../battle/runtime";
import { b4Scenario, type B4Case } from "./b4-scenarios";
import { bearingShowcase, continuousFrontageShowcase, eliteTrialConfiguration, recoveryShowcase, rejoinShowcase } from "./sandbox-configurations";
import { withBattleRules } from "./support-scenarios";

export type B5Variant = "b4" | "bearing" | "recovery" | "play";
const labels: Record<B4Case, string> = {
  A: "單方陣對戰", E: "25 強兵對 75 弱兵", reinforce: "原始多方陣突破及支援",
  elite: "精銳方陣連續突破", officer: "士官死亡", narrow: "窄橋",
};
const variants: Record<B5Variant, string> = { b4: "B.4", bearing: "B.5-2", recovery: "B.5-3", play: "B.5" };
export type B5Preset = `b5:${B4Case}:${B5Variant}`;
export const b5Presets = Object.fromEntries(Object.entries(labels).flatMap(([key, label]) =>
  Object.entries(variants).map(([version, name]) => [`b5:${key}:${version}`, `${name}｜${label}`]))) as Record<B5Preset, string>;
export function b5Preset(preset: B5Preset) {
  const [, key, variant] = preset.split(":");
  return b5Scenario(key as B4Case, variant as B5Variant);
}

export function b5Scenario(key: B4Case, variant: B5Variant) {
  const baseline = b4Scenario(key, "play");
  if (variant === "b4") return baseline;
  const [config, showcase] = {
    bearing: [bearingConfiguration, bearingShowcase],
    recovery: [recoveryConfiguration, recoveryShowcase],
    play: [continuousFrontageConfiguration, continuousFrontageShowcase],
  }[variant];
  return withBattleRules(baseline, key === "E" ? showcase : key === "elite" ? eliteTrialConfiguration(config) : config);
}

export type RejoinPreset = `b51:${B4Case}:play`;
export const rejoinPresets = Object.fromEntries(Object.entries(labels).map(([key, label]) =>
  [`b51:${key}:play`, `B.5.1｜${label}`])) as Record<RejoinPreset, string>;
export function rejoinPreset(preset: RejoinPreset) {
  return rejoinScenario(preset.split(":")[1] as B4Case);
}
export function rejoinScenario(key: B4Case) {
  const config = key === "E" ? rejoinShowcase : key === "elite" ? eliteTrialConfiguration(rejoinConfiguration) : rejoinConfiguration;
  return withBattleRules(b4Scenario(key, "play"), config);
}
