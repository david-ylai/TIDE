import { bearingConfiguration, recoveryConfiguration } from "../battle/runtime";
import { b4Scenario, type B4Case } from "./b4-scenarios";
import { bearingShowcase, eliteTrialConfiguration, recoveryShowcase } from "./sandbox-configurations";
import { withBattleRules } from "./support-scenarios";

export type B5Variant = "b4" | "bearing" | "recovery";
export function b5Scenario(key: B4Case, variant: B5Variant) {
  const baseline = b4Scenario(key, "play");
  if (variant === "b4") return baseline;
  const config = variant === "recovery" ? recoveryConfiguration : bearingConfiguration;
  return withBattleRules(baseline, key === "E" ? variant === "recovery" ? recoveryShowcase : bearingShowcase :
    key === "elite" ? eliteTrialConfiguration(config) : config);
}
