import type { BattlefieldGeometry, HighlandDefinition, HighlandId, Obstacle, TerrainKind, TerrainZone } from "../../battle-core/domain";

// Debug geometry, not a V4 campaign or a map approval.
export const highlandRangeBonus = 160;
const common = {
  platform: { x: 650, y: 310, width: 400, height: 220 },
  height: 1,
  wallHeight: 1.6,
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
export const prototypeHighlands: Record<HighlandId, HighlandDefinition> = {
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

export const frontPlateau: HighlandDefinition = {
  ...common, id: "single-front", name: "正坡石寨", hint: "正面寬坡可進攻，兩側與後方為山壁。",
  walls: [sides[0], sides[1], { x: 630, y: 290, width: 440, height: 20 },
    { x: 630, y: 530, width: 140, height: 20 }, { x: 930, y: 530, width: 140, height: 20 }],
  ramps: [{ x: 770, y: 518, width: 160, height: 72,
    entry: { x: 850, y: 580 }, exit: { x: 850, y: 500 } }],
};

export const prototypeTerrains: Record<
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

export const prototypeWorld: BattlefieldGeometry = {
  width: 960, height: 1120, frontY: 650, friendlyOriginY: 590, enemyFrontY: 485, maxZoom: 1.75,
};
