import { bearingConfiguration, continuousFrontageConfiguration, recoveryConfiguration } from "../battle/runtime";
import { b4Scenario, type B4Case } from "./b4-scenarios";
import { bearingShowcase, continuousFrontageShowcase, eliteTrialConfiguration, recoveryShowcase } from "./sandbox-configurations";
import { withBattleRules } from "./support-scenarios";

export type B5Variant = "b4" | "bearing" | "recovery" | "play";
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
