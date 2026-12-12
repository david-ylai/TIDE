import type { BattleScenario } from "../battle/scenario";
import { archerTrialConfiguration, slopeArchers } from "../battle/runtime";
import { prototypeArmy, type PrototypePlacement } from "./c1-scenarios";
import { prototypeWorld } from "./prototype-terrain";
import { withBattleRules } from "./support-scenarios";

export const archerLabels = {
  R1: "弓箭手對劍士", R2: "盾兵保護弓箭手", R3: "弓箭手前後排對照", R4: "高地弓箭手", R5: "弓兵重新接敵",
} as const;
export type ArcherCase = keyof typeof archerLabels;
export type ArcherPreset = `c2:${ArcherCase}:standard` | "c2:R3:forward" |
  `c23:${ArcherCase | "R4B"}:standard` | "c23:R3:forward";
const setups: Record<ArcherCase, { blue: readonly PrototypePlacement[]; red: readonly PrototypePlacement[] }> = {
  R1: { blue: [["archer", 20, 480, 756]], red: [["infantry", 20, 480, 425]] },
  R2: { blue: [["shield", 15, 480, 632], ["archer", 15, 480, 710]], red: [["infantry", 25, 480, 470]] },
  R3: { blue: [["shield", 15, 480, 632], ["archer", 15, 480, 710]], red: [["infantry", 25, 480, 470]] },
  R4: { blue: [["archer", 15, 854, 446]], red: [["infantry", 20, 845, 640]] },
  R5: { blue: [["archer", 25, 480, 930]], red: [["infantry", 10, 480, 660], ["infantry", 10, 480, 127]] },
};
export const lineLabels = { ...archerLabels, R4: "高地 A：後方坡道", R4B: "高地 B：正面斜坡（新增）" };
export const archerPresets = Object.fromEntries(([["c23",lineLabels],["c2",archerLabels]] as const).flatMap(
  ([prefix, labels]) => Object.entries(labels).flatMap(([k,label]) =>
    (k === "R3" ? ["standard","forward"] : ["standard"]).map(v =>
      [`${prefix}:${k}:${v}`, `${prefix==="c23"?"C.2.3":"C.2"}｜${label}${v==="forward"?"・弓兵在前":""}`])))) as Record<ArcherPreset,string>;
export function archerScenario(key: ArcherCase, forward = false): BattleScenario {
  const { blue, red } = setups[key];
  const facing = key === "R3" && forward
    ? blue.map(([kind, count, x, y]): PrototypePlacement => [kind, count, x, 1342 - y]) : blue;
  const scene: BattleScenario["scene"] = key === "R4" ? {
    terrain: "highland", highlandId: "single-rear", world: { ...prototypeWorld, width: 1280 },
  } : { terrain: "plains" };
  return withBattleRules({
    schemaVersion: 1, seed: 0, configurationVersion: "", rulesVersion: "", scene,
    armies: [prototypeArmy("blue", facing), prototypeArmy("red", red)],
  }, archerTrialConfiguration);
}
export function archerPreset(preset: ArcherPreset) {
  const [prefix, key, layout] = preset.split(":");
  if (prefix==="c23") return lineScenario(key as ArcherCase | "R4B",layout==="forward");
  return archerScenario(key as ArcherCase, layout === "forward");
}

export function lineScenario(key: ArcherCase | "R4B", forward = false) {
  const original = archerScenario(key === "R4B" ? "R4" : key, forward);
  return withBattleRules(key === "R4B" ?
    { ...original, scene: { ...original.scene, highlandId: "single-front" } } : original, slopeArchers);
}
