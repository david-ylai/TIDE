import { compactCadenceConfiguration, compactContactConfiguration } from "../battle/runtime";
import { compactCadenceShowcase, compactContactShowcase } from "./sandbox-configurations";
import { withBattleRules } from "./support-scenarios";
import { tacticalScenario, type TacticCase } from "./tactical-scenarios";

export type B4Case = Exclude<TacticCase, "layout">;
export type B4Variant = "b3" | "density" | "cadence";

export function b4Scenario(key: B4Case, variant: B4Variant) {
  const base = tacticalScenario(key);
  if (variant === "b3") return base;
  return withBattleRules(base, variant === "cadence" ?
    (key === "E" ? compactCadenceShowcase : compactCadenceConfiguration) :
    (key === "E" ? compactContactShowcase : compactContactConfiguration));
}
