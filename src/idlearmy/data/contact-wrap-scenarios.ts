import type { BattleScenario } from "../battle/scenario";
import { contactWrapConfiguration } from "../battle/runtime";
import { contactWrapShowcaseConfiguration } from "./sandbox-configurations";
import { twoRankScenario } from "./two-rank-scenarios";

export type WrapCase = "A" | "E" | "E2";
export type WrapPreset = "contactWrapA" | "contactWrapE" | "contactWrapE2" | "twoRankE2";
export const wrapPresets: Record<WrapPreset, string> = {
  contactWrapA: "A.3 A｜單方陣對戰",
  contactWrapE: "A.3 E｜25 強兵對 75 弱兵",
  contactWrapE2: "A.3 E2｜25 對 75・寬部署",
  twoRankE2: "A.2 E2｜25 對 75・寬部署",
};

export function contactWrapScenario(key: WrapCase, baseline = false): BattleScenario {
  const base = twoRankScenario(key === "A" ? "A" : "E");
  const config = key === "A" ? contactWrapConfiguration : contactWrapShowcaseConfiguration;
  const rules = baseline ? {} : { configurationVersion: config.version, rulesVersion: config.rulesVersion };
  if (key !== "E2") return { ...base, ...rules };
  const [blue, red] = base.armies;
  return { ...base, ...rules, armies: [blue, {
    ...red, positions: { ...red.positions,
      "line-1": { ...red.positions["line-1"], x: 396 }, "line-2": { ...red.positions["line-2"], x: 564 } },
  }] };
}

export function wrapPreset(preset: WrapPreset): BattleScenario {
  return preset === "twoRankE2" ? contactWrapScenario("E2", true) :
    contactWrapScenario(preset.slice("contactWrap".length) as WrapCase);
}
