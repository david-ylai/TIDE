import type { UnitKind } from "../../battle-core/domain";
import { activeFrontlineConfiguration, combatQualityConfiguration } from "../battle/runtime";
import type { BattleScenario } from "../battle/scenario";
import { initialFormation } from "../progression";
import { qualityScenario } from "./combat-quality-scenarios";

const labels = {
  A: "短兵器・開闊戰線",
  B: "長槍・多排接戰",
  C: "兩陣・整體單側推進",
  D: "三陣・分配接戰區",
  E: "跨方陣長槍支援",
  F: "狹窄・穩定待命",
  G: "自然傷亡與局部補位",
  H: "左側受阻・整體向右",
} as const;

export type FrontageCase = keyof typeof labels;
export const frontageCases = Object.keys(labels) as FrontageCase[];
export type FrontagePreset = `frontage${FrontageCase}` | `frontage${FrontageCase}v2`;
export const frontagePresets = Object.fromEntries(frontageCases.flatMap(key => [
  [`frontage${key}`, `v3 ${key}｜${labels[key]}`], [`frontage${key}v2`, `v2 ${key}｜${labels[key]}`],
])) as Record<FrontagePreset, string>;

type Placement = readonly [x: number, y: number, kind: UnitKind, count: number];
const army = (id: string, placements: readonly Placement[]) => {
  const formations = placements.map(([, , kind, count], i) => ({
    ...initialFormation(`line-${i}`, kind), soldierCount: count, tier: count > 20 ? "advanced" as const : "normal" as const,
  }));
  return { progress: { id, formations }, positions: Object.fromEntries(placements.map(([x, y], i) => [formations[i].id, { x, y }])) };
};

export function frontageScenario(key: FrontageCase, old = false): BattleScenario {
  const config = old ? combatQualityConfiguration : activeFrontlineConfiguration;
  const version = { configurationVersion: config.version, rulesVersion: config.rulesVersion };
  if (key === "E") return { ...qualityScenario("qualityPikes"), ...version };
  const single = key === "A" || key === "B" || key === "G";
  const kind = key === "B" || key === "C" || key === "D" || key === "H" ? "spearman" : "infantry";
  const blue: Placement[] = [[480, 624, kind, single ? 25 : 20]];
  if (!single) blue.push([480, 683, kind, 20]);
  if (key === "D") blue.push([480, 742, kind, 20]);
  const red: Placement[] = [[480, 468, key === "G" ? "spearman" : "infantry", 25]];
  if (key === "D" || key === "H") red.push([541, 464, "infantry", 20]);
  if (key === "D") red.push([419, 464, "infantry", 20]);
  const left = { x: 0, y: 405, width: 439, height: 260 };
  const right = { x: 521, y: 405, width: 439, height: 260 };
  return {
    schemaVersion: 1, seed: 0, ...version, scene: { terrain: "plains" },
    armies: [army("blue", blue), army("red", red)],
    ...(key === "F" || key === "H" ? { commands: [{ type: "testBlockers", tick: 0,
      obstacles: key === "F" ? [left, right] : [left] }] } : {}),
  };
}

export function frontagePreset(preset: FrontagePreset): BattleScenario {
  return frontageScenario(preset.charAt("frontage".length) as FrontageCase, preset.endsWith("v2"));
}
