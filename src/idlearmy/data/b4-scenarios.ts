import { compactContactConfiguration } from "../battle/runtime";
import { compactContactShowcase } from "./sandbox-configurations";
import { withBattleRules } from "./support-scenarios";
import { tacticalScenario, type TacticCase } from "./tactical-scenarios";

export type B4Case = Exclude<TacticCase, "layout">;
export type B4Variant = "b3" | "density";

export function b4Scenario(key: B4Case, variant: B4Variant) {
  const base = tacticalScenario(key);
  if (variant === "b3") return base;
  return withBattleRules(base, key === "E" ? compactContactShowcase : compactContactConfiguration);
}
