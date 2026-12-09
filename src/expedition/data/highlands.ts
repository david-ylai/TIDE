import type { Point } from "../model";
export type HighlandId = "single-rear" | "twin-rear" | "narrow-rear";
export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}
export interface HighlandDefinition {
  id: HighlandId;
  name: string;
  platform: Rect;
  height: number;
  wallHeight: number;
  walls: Rect[];
  ramps: (Rect & { entry: Point; exit: Point })[];
  guardCenters: Point[];
  maxRegiments: number;
  regimentSize: number;
  rangeBonus: number;
  cover: number;
  rampSpeed: number;
  hint: string;
}
export const highlandRangeBonus = 160;
const common = {
  platform: { x: 650, y: 310, width: 400, height: 220 },
  height: 1,
  wallHeight: 1.6,
  guardCenters: [
    { x: 730, y: 440 },
    { x: 970, y: 440 },
  ],
  maxRegiments: 2,
  regimentSize: 50,
  rangeBonus: highlandRangeBonus,
  cover: 0.08,
  rampSpeed: 0.72,
  hint: "敵方弓兵占據高地，正面無法攀登，需從側後方坡道進攻。",
};
const sides = [
  { x: 630, y: 290, width: 20, height: 260 },
  { x: 1050, y: 290, width: 20, height: 260 },
  { x: 630, y: 530, width: 440, height: 20 },
];
const ramp = (x: number, width: number) => ({
  x,
  y: 220,
  width,
  height: 102,
  entry: { x: x + width / 2, y: 240 },
  exit: { x: x + width / 2, y: 340 },
});
export const highlands: Record<HighlandId, HighlandDefinition> = {
  "single-rear": {
    ...common,
    id: "single-rear",
    name: "後坡石寨",
    walls: [
      ...sides,
      { x: 630, y: 290, width: 70, height: 20 },
      { x: 800, y: 290, width: 270, height: 20 },
    ],
    ramps: [ramp(700, 100)],
  },
  "twin-rear": {
    ...common,
    id: "twin-rear",
    name: "雙坡高堡",
    walls: [
      ...sides,
      { x: 630, y: 290, width: 70, height: 20 },
      { x: 800, y: 290, width: 100, height: 20 },
      { x: 1000, y: 290, width: 70, height: 20 },
    ],
    ramps: [ramp(700, 100), ramp(900, 100)],
  },
  "narrow-rear": {
    ...common,
    id: "narrow-rear",
    name: "隘坡山城",
    walls: [
      ...sides,
      { x: 630, y: 290, width: 185, height: 20 },
      { x: 885, y: 290, width: 185, height: 20 },
    ],
    ramps: [ramp(815, 70)],
  },
};
export const highlandStages: Record<number, HighlandId> = {
  6: "single-rear",
  9: "twin-rear",
  13: "narrow-rear",
};
export const highlandNavigationRules = {
  targetDrift: 70,
  meleeHeightTolerance: 0.35,
  archerEyeHeight: 1.4,
  targetHeight: 0.6,
  arrowArcHeight: 1.25,
  arrowArcDistance: 180,
  heightPixels: 18,
} as const;
