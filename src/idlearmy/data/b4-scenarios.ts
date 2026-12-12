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
