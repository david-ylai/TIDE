import type { BattleScenario } from "../battle/scenario";
import { pressurePlaytestConfiguration, twoRankComparisonConfiguration, twoRankPlaytestConfiguration } from "../battle/runtime";
import { pressureScenario, type ExperimentCase } from "./engagement-experiment-scenarios";
import { twoRankShowcaseConfigurations } from "./sandbox-configurations";

export type TwoRankCase = ExperimentCase | "E";
type Variant = "baseline" | "equal" | "play";
export type TwoRankPreset = `twoRank${TwoRankCase}` | `twoRank${TwoRankCase}Equal` | "twoRankEPressure";
const labels = { A: "單陣正面", B: "寬敵軍戰線", C: "雙陣（開發觀察）", D: "傷亡補位", E: "25 強兵對 75 弱兵" } as const;
export const twoRankPresets = Object.fromEntries([
  ...Object.entries(labels).flatMap(([key, label]) => [
    [`twoRank${key}`, `A.2 ${key}（略快）｜${label}`], [`twoRank${key}Equal`, `A.2 ${key}（等速）｜${label}`],
  ]),
  ["twoRankEPressure", "A.1 E｜25 強兵對 75 弱兵"],
]) as Record<TwoRankPreset, string>;

const profiles = { baseline: pressurePlaytestConfiguration, equal: twoRankComparisonConfiguration, play: twoRankPlaytestConfiguration };

export function twoRankScenario(key: TwoRankCase, variant: Variant = "play", narrow?: "narrow"): BattleScenario {
  if (key !== "E") {
    const { version, rulesVersion } = profiles[variant];
    return { ...pressureScenario(key, false, narrow), configurationVersion: version, rulesVersion };
  }
  const base = pressureScenario("A");
  const [blue, red] = base.armies;
  const { version, rulesVersion } = twoRankShowcaseConfigurations[variant];
  const formations = [0, 1, 2].map(i => ({ ...red.progress.formations[0], id: `line-${i}` }));
  return {
    ...base, configurationVersion: version, rulesVersion,
    armies: [blue, {
      progress: { id: red.progress.id, formations },
      positions: { "line-0": { x: 480, y: 468 }, "line-1": { x: 436, y: 403 }, "line-2": { x: 524, y: 403 } },
    }],
  };
}

export function twoRankPreset(preset: TwoRankPreset): BattleScenario {
  return twoRankScenario(preset.charAt("twoRank".length) as TwoRankCase,
    preset.endsWith("Equal") ? "equal" : preset === "twoRankEPressure" ? "baseline" : "play");
}
