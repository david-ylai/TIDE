import type { ArmyBattleSetup } from "../battle/contracts";
import { scenarioSetup, type BattleScenario } from "../battle/scenario";
import { defaultBattleConfiguration } from "../battle/runtime";
import { initialFormation } from "../progression";

export type SandboxScenario = "contact" | "timeLimit" | "seedProbe";

export const sandboxScenarios: Record<SandboxScenario, string> = {
  contact: "小規模接戰",
  timeLimit: "120 秒戰力判定",
  seedProbe: "種子事件測試",
};

/** Temporary debug profiles, not V4 unit balance or a production power formula. */
export function sandboxScenario(scenario: SandboxScenario): BattleScenario {
  const timeout = scenario === "timeLimit";
  const probe = scenario === "seedProbe";
  return {
    schemaVersion: 1,
    configurationVersion: timeout ? "prototype-time-limit-v1" :
      probe ? "prototype-seed-probe-v1" : defaultBattleConfiguration.version,
    rulesVersion: defaultBattleConfiguration.rulesVersion,
    seed: probe ? 42 : 0,
    ...(probe ? {
      commands: [0, 7, 7, 18, 30].map(tick => ({
        tick, type: "skill" as const, armyId: "blue", skillId: "probe",
      })),
    } : {}),
    scene: { terrain: "plains" },
    armies: [
      {
        progress: {
          id: "blue",
          formations: [
            initialFormation("line", "infantry"),
            initialFormation("support", "archer"),
          ],
        },
        positions: {
          line: { x: 480, y: 650 },
          support: { x: 480, y: 775 },
        },
      },
      {
        progress: {
          id: "red",
          formations: timeout
            ? [initialFormation("line", "infantry")]
            : [
                initialFormation("line", "spearman"),
                initialFormation("support", "archer"),
              ],
        },
        positions: {
          line: { x: 475, y: 445 },
          ...(timeout ? {} : { support: { x: 525, y: 345 } }),
        },
      },
    ],
  };
}

// Headless unit tests may further adjust a preset's typed setup.
export function sandboxSetup(scenario: SandboxScenario): ArmyBattleSetup {
  return scenarioSetup(sandboxScenario(scenario));
}
