import type { BattleScenario } from "../battle/scenario";
import { engagementExperimentConfiguration } from "../battle/runtime";
import { frontageScenario, type FrontageCase } from "./frontage-scenarios";
import { initialFormation } from "../progression";

export type ExperimentCase = "A" | "B" | "C" | "D";
export type ExperimentPreset = `experiment${ExperimentCase}` | `experiment${ExperimentCase}v3`;

const labels = { A: "同寬短兵器對陣", B: "短兵器對寬敵面", C: "前後兩陣局部接戰", D: "自然傷亡與補位" } as const;
export const experimentCases = Object.keys(labels) as ExperimentCase[];
export const experimentPresets = Object.fromEntries(experimentCases.flatMap(key => [
  [`experiment${key}`, `實驗 ${key}｜${labels[key]}`], [`experiment${key}v3`, `v3 ${key}｜${labels[key]}`],
])) as Record<ExperimentPreset, string>;

export function experimentScenario(key: ExperimentCase, baseline = false,
  extra?: "narrow"): BattleScenario {
  const baselineCase: FrontageCase = key === "C" || extra ? "F" : "A";
  const scene = frontageScenario(baselineCase);
  const [blue, red] = scene.armies;
  const wide = key === "B" || (key === "C" && !extra);
  const configuration = baseline ? {} : { configurationVersion: engagementExperimentConfiguration.version,
    rulesVersion: engagementExperimentConfiguration.rulesVersion };
  return {
    ...scene, ...configuration, seed: key === "D" ? 19 : scene.seed,
    commands: extra ? scene.commands : undefined,
    armies: [blue, wide ? {
      progress: { id: red.progress.id, formations: [...red.progress.formations, initialFormation("line-1", "infantry")] },
      positions: { "line-0": { x: 452, y: 468 }, "line-1": { x: 515, y: 469 } },
    } : key === "D" ? { ...red, positions: { "line-0": { x: 502, y: 460 } } } : red],
  };
}

export function experimentPreset(preset: ExperimentPreset): BattleScenario {
  return experimentScenario(preset.charAt("experiment".length) as ExperimentCase, preset.endsWith("v3"));
}
