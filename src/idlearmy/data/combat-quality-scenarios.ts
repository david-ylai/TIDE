import type { UnitKind } from "../../battle-core/domain";
import { combatQualityConfiguration } from "../battle/runtime";
import type { BattleScenario } from "../battle/scenario";
import { initialFormation } from "../progression";
import { frontlineScenario } from "./frontline-scenarios";
import { qualityLossConfiguration } from "./sandbox-configurations";

export const qualityScenarios = {
  qualityLine: "V4.2 A｜穩定正面接戰",
  qualityOpen: "V4.2 B｜短兵器・開闊",
  qualityLane: "V4.2 B｜短兵器・一方陣寬通道",
  qualityPikes: "V4.2 C｜步兵與跨方陣長槍支援",
  qualityDeep: "V4.2 D｜深層防線",
  qualityLoss: "V4.2 E｜前排傷亡與補位",
  qualityMulti: "V4.2 F｜多方陣接戰",
} as const;

type Placement = readonly [x: number, y: number, kind: UnitKind, count: number];

function army(id: string, placements: readonly Placement[]) {
  const formations = placements.map(([, , kind, count], i) => ({
    ...initialFormation(`line-${i}`, kind), soldierCount: count,
    tier: count > 20 ? "advanced" as const : "normal" as const,
  }));
  return { progress: { id, formations }, positions: Object.fromEntries(
    placements.map(([x, y], i) => [formations[i].id, { x, y }]),
  ) };
}

export function qualityScenario(preset: keyof typeof qualityScenarios): BattleScenario {
  const rulesVersion = combatQualityConfiguration.rulesVersion;
  const configurationVersion = combatQualityConfiguration.version;
  if (preset === "qualityLine" || preset === "qualityLoss") {
    return {
      ...frontlineScenario(preset === "qualityLine" ? "frontline" : "frontlineLoss"), rulesVersion,
      configurationVersion: preset === "qualityLoss" ? qualityLossConfiguration.version : configurationVersion,
    };
  }
  const deep = preset === "qualityDeep";
  const mixed = deep || preset === "qualityPikes" || preset === "qualityMulti";
  const multi = preset === "qualityMulti";
  const lane = preset === "qualityLane";
  return {
    schemaVersion: 1, seed: 0, configurationVersion, rulesVersion, scene: { terrain: "plains" },
    armies: [
      army("blue", mixed ? [[475, 610, "infantry", deep ? 25 : 10], [498, deep ? 672 : 651, "spearman", 10],
        ...(multi ? [[402, 610, "infantry", 20]] as const : [])] : [[480, 646, "infantry", 25]]),
      army("red", multi ? [[475, 475, "infantry", 20], [408, 475, "spearman", 20]] :
        [[480, mixed ? 476 : 448, "infantry", 25]]),
    ],
    ...(lane ? { commands: [{ type: "testBlockers", tick: 0, obstacles: [
      { x: 0, y: 490, width: 442, height: 132 }, { x: 518, y: 490, width: 442, height: 132 },
    ] }] } : {}),
  };
}
