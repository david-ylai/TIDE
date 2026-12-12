import { bearingConfiguration } from "../battle/runtime";
import { b4Scenario, type B4Case } from "./b4-scenarios";
import { bearingShowcase, eliteTrialConfiguration } from "./sandbox-configurations";
import { withBattleRules } from "./support-scenarios";

export type B5Variant = "b4" | "bearing";
export function b5Scenario(key: B4Case, variant: B5Variant) {
  const baseline = b4Scenario(key, "play");
  if (variant === "b4") return baseline;
  return withBattleRules(baseline, key === "E" ? bearingShowcase :
    key === "elite" ? eliteTrialConfiguration(bearingConfiguration) : bearingConfiguration);
}
