import { frontierStages } from "./chapters/frontier";
import { ruinsStages } from "./chapters/ruins";
import { highlandStages } from "./chapters/highlands";
import type { MetaKey } from "../model";
export const stages = [...frontierStages, ...ruinsStages, ...highlandStages];
export const metaUpgrades: Record<
  MetaKey,
  { name: string; effect: string; cost: number; cap: number; value: number }
> = {
  vitality: {
    name: "軍團韌性",
    effect: "全軍血量 +4%",
    cost: 4,
    cap: 5,
    value: 0.04,
  },
  weapons: {
    name: "精製兵器",
    effect: "全軍傷害 +3%",
    cost: 4,
    cap: 5,
    value: 0.03,
  },
  logistics: {
    name: "遠征補給",
    effect: "勝利補給 +4%",
    cost: 4,
    cap: 5,
    value: 0.04,
  },
};
