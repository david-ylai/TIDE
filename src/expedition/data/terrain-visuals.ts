import type { Point, TerrainKind } from "../model";

export interface TerrainPalette {
  ground: readonly [string, string, string, string];
  soil: readonly [string, string, string];
  stone: readonly [string, string, string];
  water: readonly [string, string, string];
  foliage: readonly [string, string, string];
  wood: readonly [string, string, string];
  flowers: readonly [string, string];
}
export type SceneryKind =
  | "tree"
  | "bush"
  | "rocks"
  | "stump"
  | "ruin"
  | "tent"
  | "supplies"
  | "banner"
  | "reeds";
export interface SceneryProp extends Point {
  kind: SceneryKind;
  scale?: number;
  variant?: number;
  team?: "friendly" | "enemy";
  alpha?: number;
}
export interface TerrainVisualDefinition {
  seed: number;
  palette: TerrainPalette;
  paths: readonly { points: readonly Point[]; width: number; alpha: number }[];
  props: readonly SceneryProp[];
}
export const sceneryTeams = {
  friendly: ["#477eb1", "#a4d1e6", "#e5d59a"],
  enemy: ["#a76558", "#e4af88", "#eddbaf"],
} as const;
const wood = ["#746447", "#a28a61", "#d0b880"] as const;
const camps: readonly SceneryProp[] = [
  { kind: "tent", x: 208, y: 954, team: "friendly", scale: 1.2 },
  { kind: "supplies", x: 264, y: 978 },
  { kind: "banner", x: 284, y: 950, team: "friendly" },
  { kind: "tent", x: 758, y: 974, team: "friendly" },
  { kind: "banner", x: 704, y: 960, team: "friendly" },
  { kind: "supplies", x: 728, y: 1004 },
  { kind: "ruin", x: 232, y: 144, scale: 1.1 },
  { kind: "banner", x: 276, y: 172, team: "enemy" },
  { kind: "tent", x: 720, y: 164, team: "enemy" },
  { kind: "banner", x: 678, y: 168, team: "enemy" },
];

// Decorative only: collision, speed and range remain owned by data/terrains.ts.
export const terrainVisuals: Record<TerrainKind, TerrainVisualDefinition> = {
  plains: {
    seed: 8317,
    palette: {
      ground: ["#80a965", "#89b06e", "#94b977", "#a4c382"],
      soil: ["#969668", "#aea878", "#c4b88b"],
      stone: ["#798b79", "#acb8a0", "#d1d8b8"],
      water: ["#668f8e", "#89b3aa", "#b2d1bb"],
      foliage: ["#487951", "#69945b", "#8cb36b"],
      wood,
      flowers: ["#e5d394", "#dfb9ad"],
    },
    paths: [
      {
        points: [
          { x: 466, y: 1120 },
          { x: 448, y: 820 },
          { x: 520, y: 600 },
          { x: 470, y: 350 },
          { x: 488, y: 0 },
        ],
        width: 64,
        alpha: 0.46,
      },
      {
        points: [
          { x: 130, y: 960 },
          { x: 340, y: 884 },
          { x: 466, y: 820 },
        ],
        width: 32,
        alpha: 0.35,
      },
      {
        points: [
          { x: 520, y: 600 },
          { x: 714, y: 450 },
          { x: 840, y: 304 },
        ],
        width: 26,
        alpha: 0.3,
      },
    ],
    props: [
      ...camps,
      { kind: "tree", x: 100, y: 278, scale: 1.6 },
      { kind: "tree", x: 850, y: 338, scale: 1.5 },
      { kind: "tree", x: 126, y: 754, scale: 1.3 },
      { kind: "tree", x: 848, y: 852, scale: 1.6 },
      { kind: "bush", x: 294, y: 300, scale: 1.4 },
      { kind: "rocks", x: 678, y: 682 },
      { kind: "stump", x: 226, y: 584 },
      { kind: "ruin", x: 790, y: 574, scale: 0.8 },
    ],
  },
  bridge: {
    seed: 19463,
    palette: {
      ground: ["#7fa86d", "#89b476", "#95bf80", "#acd090"],
      soil: ["#8c9173", "#a3a389", "#bebc9c"],
      stone: ["#647a7e", "#97aba8", "#c1d0be"],
      water: ["#3d7896", "#5697ad", "#96c8d0"],
      foliage: ["#41745d", "#64946c", "#88b77d"],
      wood,
      flowers: ["#e8d799", "#d2b8d2"],
    },
    paths: [
      {
        points: [
          { x: 490, y: 1120 },
          { x: 480, y: 780 },
          { x: 480, y: 560 },
          { x: 480, y: 350 },
          { x: 440, y: 0 },
        ],
        width: 100,
        alpha: 0.5,
      },
    ],
    props: [
      ...camps,
      { kind: "tree", x: 144, y: 302, scale: 1.6 },
      { kind: "tree", x: 836, y: 858, scale: 1.7 },
      { kind: "ruin", x: 314, y: 406, scale: 0.8 },
      { kind: "ruin", x: 658, y: 716, scale: 0.85 },
      { kind: "rocks", x: 236, y: 460, scale: 1.6 },
      { kind: "rocks", x: 752, y: 660, scale: 1.5 },
      { kind: "bush", x: 300, y: 754 },
      { kind: "bush", x: 690, y: 350 },
    ],
  },
  swamp: {
    seed: 31891,
    palette: {
      ground: ["#78947b", "#86a487", "#93af90", "#a8bb9a"],
      soil: ["#6d7b68", "#8a9275", "#a8aa83"],
      stone: ["#687d78", "#98aaa0", "#c6cec0"],
      water: ["#527e7b", "#699790", "#94b9aa"],
      foliage: ["#4e7160", "#76906b", "#9ab281"],
      wood,
      flowers: ["#c5bd8c", "#c1aad0"],
    },
    paths: [
      {
        points: [
          { x: 490, y: 1120 },
          { x: 530, y: 816 },
          { x: 470, y: 610 },
          { x: 488, y: 340 },
          { x: 444, y: 0 },
        ],
        width: 62,
        alpha: 0.28,
      },
    ],
    props: [
      ...camps,
      { kind: "tree", x: 102, y: 346, scale: 1.4 },
      { kind: "stump", x: 146, y: 820, scale: 1.4 },
      { kind: "tree", x: 852, y: 850, scale: 1.3 },
      { kind: "stump", x: 800, y: 312 },
      { kind: "ruin", x: 242, y: 746, scale: 0.9 },
      { kind: "rocks", x: 722, y: 350 },
      { kind: "reeds", x: 188, y: 478, scale: 1.5 },
      { kind: "reeds", x: 756, y: 628, scale: 1.5 },
    ],
  },
  forest: {
    seed: 47521,
    palette: {
      ground: ["#628b66", "#729b72", "#80a67b", "#96b785"],
      soil: ["#7a8061", "#989474", "#b4ad8a"],
      stone: ["#64796c", "#99aa8d", "#c0c9a7"],
      water: ["#54847f", "#78a299", "#a8c5ac"],
      foliage: ["#3f6f51", "#5b875d", "#80a16a"],
      wood,
      flowers: ["#d8c991", "#cfafce"],
    },
    paths: [
      {
        points: [
          { x: 480, y: 1120 },
          { x: 475, y: 850 },
          { x: 486, y: 640 },
          { x: 474, y: 360 },
          { x: 480, y: 0 },
        ],
        width: 64,
        alpha: 0.55,
      },
      {
        points: [
          { x: 486, y: 640 },
          { x: 676, y: 830 },
          { x: 820, y: 898 },
        ],
        width: 24,
        alpha: 0.3,
      },
    ],
    props: [
      ...camps,
      ...[124, 224, 324, 636, 736, 836].flatMap((x, i): SceneryProp[] => [
        { kind: "tree", x, y: 318 + (i % 3) * 28, scale: 1.3, alpha: 0.82 },
        {
          kind: "tree",
          x: x + 16,
          y: 714 - (i % 3) * 20,
          scale: 1.35,
          alpha: 0.82,
        },
      ]),
      { kind: "ruin", x: 176, y: 842, scale: 0.9 },
      { kind: "stump", x: 380, y: 484 },
      { kind: "bush", x: 610, y: 520, scale: 1.5 },
    ],
  },
  highland: {
    seed: 62507,
    palette: {
      ground: ["#859b72", "#95ac80", "#a5ba8d", "#becb9e"],
      soil: ["#989985", "#b0ad94", "#c9c1a6"],
      stone: ["#737f81", "#9da9a4", "#d0d7c2"],
      water: ["#688e94", "#88acae", "#b2ccca"],
      foliage: ["#5a7958", "#7a9466", "#9cb680"],
      wood,
      flowers: ["#ded29b", "#babace"],
    },
    paths: [
      {
        points: [
          { x: 488, y: 1120 },
          { x: 480, y: 850 },
          { x: 458, y: 586 },
          { x: 494, y: 280 },
          { x: 480, y: 0 },
        ],
        width: 56,
        alpha: 0.5,
      },
      {
        points: [
          { x: 480, y: 850 },
          { x: 340, y: 750 },
          { x: 280, y: 650 },
        ],
        width: 32,
        alpha: 0.6,
      },
      {
        points: [
          { x: 458, y: 586 },
          { x: 624, y: 478 },
          { x: 666, y: 376 },
        ],
        width: 32,
        alpha: 0.6,
      },
    ],
    props: [
      ...camps,
      { kind: "rocks", x: 130, y: 384, scale: 1.9 },
      { kind: "rocks", x: 838, y: 598, scale: 1.9 },
      { kind: "ruin", x: 220, y: 542, scale: 1.2 },
      { kind: "ruin", x: 756, y: 826, scale: 1.1 },
      { kind: "tree", x: 136, y: 850, scale: 1.15 },
      { kind: "tree", x: 830, y: 236, scale: 1.15 },
      { kind: "bush", x: 700, y: 690 },
    ],
  },
};
