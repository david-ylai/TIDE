import type { BattleScenario } from "../battle/scenario";
import { prototypeArmy, type PrototypePlacement } from "./c1-scenarios";
import { bridgeClearance, bridgeLaneWidth, formationBridgeConfigurations, type BridgeWidth } from "./formation-bridges";
import { withBattleRules } from "./support-scenarios";

export const bridgeReviewScenes = [
  { id: "B1", label: "一陣寬橋｜騎兵過橋" },
  { id: "B2", label: "兩陣寬橋｜盾槍騎通行" },
  { id: "B4", label: "四陣寬橋｜多方陣並行" },
] as const;
export type BridgeReviewKey = typeof bridgeReviewScenes[number]["id"];
export type BridgePreset = `bridge:${BridgeReviewKey | "B3"}`;
export const bridgePresets = {
  ...Object.fromEntries(bridgeReviewScenes.map(({ id, label }) => [`bridge:${id}`, label])),
  "bridge:B3": "三陣寬橋｜幾何回歸",
} as Record<BridgePreset, string>;

export function bridgeScenario(lanes: BridgeWidth): BattleScenario {
  const gate = bridgeClearance(lanes);
  const lane = (i: number) => gate.left + (i + 0.5) * bridgeLaneWidth;
  const blue: PrototypePlacement[] = lanes === 1 ? [["cavalry", 25, lane(0), 730]] :
    lanes === 2 ? [["shield", 25, lane(0), 720], ["spearman", 25, lane(0), 807], ["cavalry", 25, lane(1), 720]] :
      Array.from({ length: lanes }, (_, i) => ["infantry", 25, lane(i), 725]);
  const red = prototypeArmy("red", Array.from({ length: lanes }, (_, i) => ["shield", 25, lane(i), 360]));
  return withBattleRules({
    schemaVersion: 1, seed: 0, configurationVersion: "", rulesVersion: "",
    scene: { terrain: "bridge" },
    armies: [prototypeArmy("blue", blue), { ...red,
      holds: Object.fromEntries(red.progress.formations.map(f => [f.id, 58])),
    }],
  }, formationBridgeConfigurations[lanes - 1]);
}

export function bridgePreset(preset: BridgePreset) {
  return bridgeScenario(Number(preset.at(-1)) as BridgeWidth);
}
