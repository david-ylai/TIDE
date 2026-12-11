import type { ArmyDeployment, ArmyBattleConfiguration } from "../battle/contracts";
import type { BattleScenario } from "../battle/scenario";
import { regimentFlankConfiguration, regimentSupportConfiguration, regimentSupportFastConfiguration } from "../battle/runtime";
import { initialFormation } from "../progression";
import { contactWrapScenario } from "./contact-wrap-scenarios";
import { regimentFlankShowcase, regimentSupportFastShowcase, regimentSupportShowcase } from "./sandbox-configurations";

type Placement = readonly [x: number, y: number, soldiers: number];
export function infantryArmy(id: string, placements: readonly Placement[]): ArmyDeployment {
  const formations = placements.map(([, , soldiers], i) => ({
    ...initialFormation(`line-${i}`, "infantry"), soldierCount: soldiers,
    tier: soldiers > 20 ? "advanced" as const : "normal" as const,
  }));
  return { progress: { id, formations },
    positions: Object.fromEntries(placements.map(([x, y], i) => [formations[i].id, { x, y }])) };
}
export function withBattleRules(scene: BattleScenario, config: ArmyBattleConfiguration): BattleScenario {
  return { ...scene, configurationVersion: config.version, rulesVersion: config.rulesVersion };
}
const displays = {
  breakthrough: "三對三｜突破與支援",
  threatened: "正面交戰｜側翼增援",
  reserves: "突破｜遇到敵軍後陣",
  pressure: "原始 25 強兵對 75 弱兵",
} as const;
export type SupportCase = keyof typeof displays;
export type SupportPreset = `support-${SupportCase}-${"normal" | "fast" | "previous"}`;
export const supportPresets = Object.fromEntries(Object.entries(displays).flatMap(([id, label]) =>
  ["normal", "fast", "previous"].map(variant => [`support-${id}-${variant}`, `B.2 ${variant}｜${label}`]))) as Record<SupportPreset, string>;

export function supportScenario(key: SupportCase, variant: "normal" | "fast" | "previous" = "normal"): BattleScenario {
  if (key === "pressure") return withBattleRules(contactWrapScenario("E"), variant === "previous" ? regimentFlankShowcase :
    variant === "fast" ? regimentSupportFastShowcase : regimentSupportShowcase);
  const armies: Record<Exclude<SupportCase, "pressure">, BattleScenario["armies"]> = {
    breakthrough: [infantryArmy("blue", [[352, 605, 25], [480, 605, 16], [608, 605, 15]]),
      infantryArmy("red", [[352, 468, 10], [480, 468, 25], [608, 468, 21]])],
    threatened: [infantryArmy("blue", [[480, 605, 25]]),
      infantryArmy("red", [[480, 468, 20], [586, 442, 15]])],
    reserves: [infantryArmy("blue", [[480, 605, 25]]),
      infantryArmy("red", [[480, 468, 10], [480, 350, 15]])],
  };
  return withBattleRules({ ...contactWrapScenario("A"), armies: armies[key] }, variant === "previous" ? regimentFlankConfiguration :
    variant === "fast" ? regimentSupportFastConfiguration : regimentSupportConfiguration);
}
export function supportPreset(preset: SupportPreset) {
  const [, key, variant] = preset.split("-");
  return supportScenario(key as SupportCase, variant as Parameters<typeof supportScenario>[1]);
}
