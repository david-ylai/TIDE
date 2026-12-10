import { createBattleKernel } from "../../battle-core/kernel";
import { idleArmyPrototypeRules } from "../data/prototype-battle-rules";
import { idleArmyRules } from "../data/foundation";
import type { ArmyBattleConfiguration } from "./contracts";

function freezeData<T>(value: T): T {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) freezeData(child);
    Object.freeze(value);
  }
  return value;
}

export function snapshotBattleConfiguration(configuration: ArmyBattleConfiguration): ArmyBattleConfiguration {
  if (!configuration.version.trim() || !configuration.rulesVersion.trim())
    throw new Error("Battle configuration and rules require versions");
  if (configuration.rules.balance.hz !== idleArmyPrototypeRules.balance.hz)
    throw new Error("V4 foundation requires the standard battle tick rate");
  return freezeData(structuredClone(configuration));
}

export const foundationBattleConfiguration = snapshotBattleConfiguration({
  version: "prototype-v1",
  rulesVersion: "v4-foundation-v1",
  rules: idleArmyPrototypeRules,
  limits: idleArmyRules,
});
export const defaultBattleConfiguration = snapshotBattleConfiguration({
  ...foundationBattleConfiguration,
  version: "prototype-v41-v1",
  rulesVersion: "v4-movement-v1",
  movement: {
    keepObstacleExitBounded: true,
    // Local, pre-contact catch-up only. Not a formal narrow-terrain or reserve rule.
    regroup: { startLag: 24, resumeLag: 7, marchScale: 0.45, maxTicks: 64, restTicks: 24, maxTrailingFraction: 0.25 },
  },
});
export const idleArmyRuntime = Object.freeze({
  kernel: createBattleKernel(defaultBattleConfiguration.rules),
});
