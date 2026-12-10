import { prototypeUnitProfiles } from "./prototype-battle-rules";
import type { ArmyBattleSetup } from "../battle/contracts";
import { initialFormation } from "../progression";

export type SandboxScenario = "contact" | "timeLimit";

export const sandboxScenarios: Record<SandboxScenario, string> = {
  contact: "小規模接戰",
  timeLimit: "120 秒戰力判定",
};

/** Temporary debug profiles, not V4 unit balance or a production power formula. */
export function sandboxSetup(scenario: SandboxScenario): ArmyBattleSetup {
  const timeout = scenario === "timeLimit";
  return {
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
          support: { x: 525, y: 345 },
        },
      },
    ],
    policies: {
      stopOnElimination: true,
      unitProfile: (formation) => {
        const stats = prototypeUnitProfiles[formation.kind];
        return {
          stats: timeout ? { ...stats, speed: 0, range: 0 } : stats,
          basePower: 1,
        };
      },
    },
  };
}
