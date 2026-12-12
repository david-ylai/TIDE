import type { ArmyDeployment } from "../battle/contracts";
import type { BattleScenario } from "../battle/scenario";
import { meleeTrialConfiguration } from "../battle/runtime";
import { initialFormation, type FormationKind } from "../progression";
import { rejoinScenario } from "./b5-scenarios";
import { withBattleRules } from "./support-scenarios";

export const meleeReviewScenes = [
  { id: "C1", label: "劍士對盾兵" },
  { id: "C2", label: "劍士對長槍兵" },
  { id: "C3", label: "盾兵與長槍兵協同" },
  { id: "C4", label: "三兵種混合對戰" },
] as const;
export type MeleeCase = (typeof meleeReviewScenes)[number]["id"];
export type MeleeLayout = "standard" | "alternate";
export type MeleePreset = `c1:${MeleeCase}:${MeleeLayout}`;

export type PrototypePlacement = readonly [FormationKind, number, number, number];
export const prototypeArmy = (id: string, placements: readonly PrototypePlacement[]): ArmyDeployment => {
  const formations = placements.map(([kind, soldiers], i) => ({
    ...initialFormation(`line-${i}`, kind), soldierCount: soldiers,
    tier: soldiers > 20 ? "advanced" as const : "normal" as const,
  }));
  return { progress: { id, formations }, positions: Object.fromEntries(placements.map(([, , x, y], i) =>
    [formations[i].id, { x, y }])) };
};
const layouts: Record<MeleeCase, { blue: readonly PrototypePlacement[]; alternative: readonly PrototypePlacement[]; red: readonly PrototypePlacement[] }> = {
  C1: { blue: [["infantry", 20, 480, 605]], alternative: [["infantry", 20, 435, 590]], red: [["shield", 20, 480, 468]] },
  C2: { blue: [["infantry", 20, 480, 605]], alternative: [["infantry", 20, 520, 590]], red: [["spearman", 20, 480, 468]] },
  C3: { blue: [["shield", 15, 480, 565], ["spearman", 15, 480, 614]],
    alternative: [["shield", 15, 480, 614], ["spearman", 15, 480, 565]], red: [["infantry", 25, 480, 468]] },
  C4: { blue: [["infantry", 16, 369, 579], ["shield", 16, 481, 565], ["spearman", 16, 481, 617]],
    alternative: [["infantry", 16, 481, 565], ["shield", 16, 369, 599], ["spearman", 16, 481, 617]],
    red: [["infantry", 16, 393, 463], ["shield", 16, 500, 479], ["spearman", 16, 504, 422]] },
};

export const meleePresets = Object.fromEntries(meleeReviewScenes.flatMap(({ id, label }) =>
  [["c1:" + id + ":standard", `C.1｜${label}`], ["c1:" + id + ":alternate", `C.1｜${label}・對照`]])) as Record<MeleePreset, string>;

export function meleeScenario(key: MeleeCase, layout: MeleeLayout = "standard"): BattleScenario {
  const { blue, alternative, red } = layouts[key];
  return withBattleRules({ ...rejoinScenario("A"), armies: [prototypeArmy("blue", layout === "standard" ? blue : alternative),
    prototypeArmy("red", red)] }, meleeTrialConfiguration);
}

export function meleePreset(preset: MeleePreset) {
  const [, key, layout] = preset.split(":");
  return meleeScenario(key as MeleeCase, layout as MeleeLayout);
}
