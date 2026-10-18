import type { TerrainKind } from "../model";
import { highlandRangeBonus } from "./highlands";
export interface TerrainZone {
  x: number;
  y: number;
  width: number;
  height: number;
  speed: number;
  range: number;
  rangeBonus?: number;
  charge: boolean;
}
export interface Obstacle {
  x: number;
  y: number;
  width: number;
  height: number;
}
export const terrains: Record<
  TerrainKind,
  {
    name: string;
    effect: string;
    color: string;
    zones: TerrainZone[];
    obstacles: Obstacle[];
  }
> = {
  plains: {
    name: "開闊草原",
    effect: "兩翼可展開，留意騎兵繞後。",
    color: "#34483c",
    zones: [],
    obstacles: [],
  },
  bridge: {
    name: "峽谷石橋",
    effect: "實體窄口限制通行，前排與長槍更重要。",
    color: "#3c4540",
    zones: [],
    obstacles: [
      { x: 0, y: 485, width: 395, height: 150 },
      { x: 565, y: 485, width: 395, height: 150 },
    ],
  },
  swamp: {
    name: "沉水沼澤",
    effect: "泥地內移速降低，騎兵無法累積衝鋒。",
    color: "#324643",
    zones: [
      {
        x: 110,
        y: 420,
        width: 740,
        height: 260,
        speed: 0.52,
        range: 1,
        charge: false,
      },
    ],
    obstacles: [],
  },
  forest: {
    name: "霧林邊界",
    effect: "林地內射程縮短，重裝步兵更容易接敵。",
    color: "#2b4035",
    zones: [
      {
        x: 50,
        y: 220,
        width: 370,
        height: 550,
        speed: 0.86,
        range: 0.6,
        charge: false,
      },
      {
        x: 540,
        y: 220,
        width: 370,
        height: 550,
        speed: 0.86,
        range: 0.6,
        charge: false,
      },
    ],
    obstacles: [],
  },
  highland: {
    name: "風脊高地",
    effect: "站上石台後射程提升，爭奪射擊位置。",
    color: "#46504a",
    zones: [
      {
        x: 160,
        y: 620,
        width: 280,
        height: 170,
        speed: 1,
        range: 1,
        rangeBonus: highlandRangeBonus,
        charge: true,
      },
      {
        x: 520,
        y: 330,
        width: 280,
        height: 170,
        speed: 1,
        range: 1,
        rangeBonus: highlandRangeBonus,
        charge: true,
      },
    ],
    obstacles: [],
  },
};
