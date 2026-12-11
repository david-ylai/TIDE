import { regimentFlankConfiguration, regimentFlankFastConfiguration } from "../battle/runtime";
import { contactWrapScenario, type WrapCase } from "./contact-wrap-scenarios";
import { regimentFlankFastShowcase, regimentFlankShowcase } from "./sandbox-configurations";

export function regimentScenario(key: WrapCase, fast = false) {
  const config = key === "A" ? (fast ? regimentFlankFastConfiguration : regimentFlankConfiguration) :
    (fast ? regimentFlankFastShowcase : regimentFlankShowcase);
  return { ...contactWrapScenario(key), configurationVersion: config.version, rulesVersion: config.rulesVersion };
}

export const regimentPresets = {
  regimentA: "B.1 A｜單方陣對戰", regimentAFast: "B.1 A｜單方陣・快攻速",
  regimentE: "B.1 E｜25 強兵對 75 弱兵", regimentEFast: "B.1 E｜25 對 75・快攻速",
  regimentE2: "B.1 E2｜寬部署", regimentE2Fast: "B.1 E2｜寬部署・快攻速",
} as const;
export type RegimentPreset = keyof typeof regimentPresets;
export function regimentPreset(preset: RegimentPreset) {
  return regimentScenario(preset.slice("regiment".length).replace("Fast", "") as WrapCase, preset.endsWith("Fast"));
}
