import type { BattleScenario } from "../battle/scenario";
import type { UnitKind } from "../../battle-core/domain";
import { frontlineConfiguration } from "../battle/runtime";
import { initialFormation } from "../progression";

export const frontlineScenarios = {
  frontline: "V4.2｜單陣正面",
  frontlineSupport: "V4.2｜同兵種支援",
  frontlineLoss: "V4.2｜前排傷亡",
  frontlineNarrow: "V4.2｜一方陣寬通道",
  frontlineWide: "V4.2｜兩方陣寬通道",
} as const;

export function frontlineScenario(preset: keyof typeof frontlineScenarios): BattleScenario {
  const loss = preset === "frontlineLoss";
  const support = preset === "frontlineSupport" || loss;
  const width = preset === "frontlineNarrow" ? 76 : preset === "frontlineWide" ? 148 : 0;
  const army = (id: string, placements: readonly (readonly [number, number, UnitKind, number])[]) => {
    const formations = placements.map(([, , kind, count], i) => ({
      ...initialFormation(`line-${i}`, kind), soldierCount: count,
      tier: count > 20 ? "advanced" as const : "normal" as const,
    }));
    return { progress: { id, formations }, positions: Object.fromEntries(
      placements.map(([x, y], i) => [formations[i].id, { x, y }]),
    ) };
  };
  return {
    schemaVersion: 1, seed: 0,
    configurationVersion: loss ? "prototype-v42-frontline-loss-v1" : frontlineConfiguration.version,
    rulesVersion: frontlineConfiguration.rulesVersion,
    scene: { terrain: "plains" },
    armies: [
      army("blue", [[width === 148 ? 445 : 480, width ? 690 : 640, "spearman", 25],
        ...(support ? [[480, 697, "spearman", 20], [480, 758, "spearman", 20]] as const :
          width === 148 ? [[515, 690, "spearman", 25]] as const : [])]),
      army("red", [[width === 148 ? 445 : 480, width ? 400 : 462, "infantry", 25],
        ...(width === 148 ? [[515, 400, "infantry", 25]] as const : [])]),
    ],
    ...(width ? { commands: [{ type: "testBlockers", tick: 0, obstacles: [
      { x: 0, y: 504, width: 480 - width / 2, height: 86 },
      { x: 480 + width / 2, y: 504, width: 480 - width / 2, height: 86 },
    ] }] } : {}),
  };
}
