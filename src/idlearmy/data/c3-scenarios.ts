import type { BattleScenario } from "../battle/scenario";
import { cavalryTrialConfiguration, mountedRejoin } from "../battle/runtime";
import { prototypeArmy, type PrototypePlacement } from "./c1-scenarios";
import { withBattleRules } from "./support-scenarios";

export const cavalryLabels = {
  K1: "騎兵對劍士", K2: "騎兵對弓箭手", K3: "騎兵側翼攻擊弓箭手",
  K4: "騎兵中央及外側部署對照", K5: "騎兵對長槍兵", K6: "窄橋阻擋衝鋒", M1: "五兵種共存",
} as const;
export type CavalryCase = keyof typeof cavalryLabels;
export type CavalryPreset = `${"c3"|"c32"}:${CavalryCase}:standard` | `${"c3"|"c32"}:K4:outer`;
const setups: Record<CavalryCase, { blue: readonly PrototypePlacement[]; red: readonly PrototypePlacement[] }> = {
  K1: { blue: [["cavalry", 20, 480, 760]], red: [["infantry", 15, 480, 431]] },
  K2: { blue: [["cavalry", 20, 490, 765]], red: [["archer", 15, 490, 392]] },
  K3: { blue: [["shield", 20, 470, 626], ["cavalry", 15, 690, 690]],
    red: [["infantry", 20, 470, 470], ["archer", 15, 507, 352]] },
  K4: { blue: [["shield", 20, 470, 626], ["cavalry", 15, 470, 713]],
    red: [["infantry", 20, 470, 470], ["archer", 15, 507, 352]] },
  K5: { blue: [["cavalry", 15, 480, 760]], red: [["spearman", 20, 480, 431]] },
  K6: { blue: [["cavalry", 15, 480, 712]], red: [["shield", 25, 480, 446]] },
  M1: { blue: [["infantry", 14, 321, 625], ["shield", 14, 483, 612], ["spearman", 14, 483, 667],
    ["archer", 14, 483, 752], ["cavalry", 14, 729, 685]],
    red: [["infantry", 14, 362, 466], ["shield", 14, 504, 466], ["spearman", 14, 504, 411],
      ["archer", 14, 601, 338], ["cavalry", 14, 248, 370]] },
};
export const cavalryPresets = {
  ...Object.fromEntries(Object.entries(cavalryLabels).map(([k, label]) => [`c32:${k}:standard`, `C.3.2｜${label}`])),
  "c32:K4:outer": "C.3.2｜外側部署對照",
  ...Object.fromEntries(Object.entries(cavalryLabels).map(([k, label]) => [`c3:${k}:standard`, `C.3｜${label}`])),
  "c3:K4:outer": "C.3｜外側部署對照",
} as Record<CavalryPreset, string>;
export function cavalryScenario(key: CavalryCase, outer = false): BattleScenario {
  const setup = key === "K4" && outer ? setups.K3 : setups[key];
  return withBattleRules({
    schemaVersion: 1, seed: 0, configurationVersion: "", rulesVersion: "",
    scene: { terrain: key === "K6" ? "bridge" : "plains" },
    armies: [prototypeArmy("blue", setup.blue), prototypeArmy("red", setup.red)],
    ...(key === "K6" ? { commands: [{ type: "testBlockers" as const, tick: 0, expectedAccepted: true, obstacles: [
      { x: 395, y: 487, width: 58, height: 146 }, { x: 507, y: 487, width: 58, height: 146 },
    ] }] } : {}),
  }, cavalryTrialConfiguration);
}
export function cavalryPreset(preset: CavalryPreset) {
  const [prefix, key, layout] = preset.split(":");
  const scene = cavalryScenario(key as CavalryCase, layout === "outer");
  return prefix === "c32" ? withBattleRules(scene,mountedRejoin) : scene;
}
export function wideCavalryScenario():BattleScenario {
  return {...cavalryScenario("K1"),armies:[
    prototypeArmy("blue",[["cavalry",15,480,810]]),
    prototypeArmy("red",[["infantry",10,480,406],["infantry",10,385,406],["infantry",10,575,406]]),
  ]};
}

export function mountedEnvelopeScenario(layout: "local" | "distant" | "foot" | "open"): BattleScenario {
  const red: PrototypePlacement[] = [["infantry",25,480,431]];
  if (layout !== "open") {
    const depth = layout === "distant" ? 185 : 431;
    red.push(["infantry",25,392,depth],["infantry",25,568,depth]);
  }
  return { ...cavalryScenario("K1"), armies: [
    prototypeArmy("blue",[[layout==="foot"?"infantry":"cavalry",25,480,765]]),
    prototypeArmy("red",red),
  ] };
}
