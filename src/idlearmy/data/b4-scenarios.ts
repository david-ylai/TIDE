import { compactCadenceConfiguration, compactContactConfiguration, independentCommandConfiguration } from "../battle/runtime";
import { compactCadenceShowcase, compactContactShowcase, independentCommandShowcase } from "./sandbox-configurations";
import { withBattleRules } from "./support-scenarios";
import { tacticalScenario, type TacticCase } from "./tactical-scenarios";

export type B4Case = Exclude<TacticCase, "layout"> | "officer";
export type B4Variant = "b3" | "density" | "cadence" | "command";

export function b4Scenario(key: B4Case, variant: B4Variant) {
  const scene = tacticalScenario(key === "officer" ? "reinforce" : key);
  const base = key !== "officer" ? scene : { ...scene, commands: [{
    type: "officerDown" as const, tick: 65, armyId: scene.armies[0].progress.id,
    formationId: scene.armies[0].progress.formations[0].id, expectedAccepted: true,
  }] };
  if (variant === "b3") return base;
  if (variant === "command") return withBattleRules(base, key === "E" ? independentCommandShowcase : independentCommandConfiguration);
  return withBattleRules(base, variant === "cadence" ?
    (key === "E" ? compactCadenceShowcase : compactCadenceConfiguration) :
    (key === "E" ? compactContactShowcase : compactContactConfiguration));
}
