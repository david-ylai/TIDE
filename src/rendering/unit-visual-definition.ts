import type { ArmyRoster, Side } from "../app/game-types";

export const UNIT_LOD_LEVELS = [0, 1, 2, 3, 4] as const;
export type UnitLod = (typeof UNIT_LOD_LEVELS)[number];

export const UNIT_ANIMATION_STATES = ["idle", "walk", "attack", "hit", "death"] as const;
export type UnitAnimationState = (typeof UNIT_ANIMATION_STATES)[number];

export type UnitSilhouette = "swordsman" | "phalanx" | "archer" | "infantry" | "cavalry" | "mage";

export interface UnitPalette {
  body: string;
  trim: string;
  weapon: string;
  shield: string;
  hit: string;
}

export interface SpriteAnimationDefinition {
  row: number;
  startFrame: number;
  frameCount: number;
  fps: number;
  loop: boolean;
}

export interface SpriteAssetDefinition {
  kind: "png" | "sprite-sheet";
  src: string;
  frameWidth: number;
  frameHeight: number;
  anchorX: number;
  anchorY: number;
  animations: Record<UnitAnimationState, SpriteAnimationDefinition>;
}

export interface UnitSideSprites {
  player: SpriteAssetDefinition | null;
  enemy: SpriteAssetDefinition | null;
}

export interface ProceduralLodDefinition {
  scale: number;
  lineWidth: number;
  showShadow: boolean;
}

export interface UnitLodVisualDefinition {
  sprite: UnitSideSprites;
  procedural: ProceduralLodDefinition;
}

export interface UnitVisualDefinition {
  troopTypeId: keyof ArmyRoster | "infantry" | "spearman" | "cavalry" | "warrior" | "ranger" | "mage";
  troopTypeIndex: 0 | 1 | 2 | 3;
  displayWidth?: number;
  displayHeight?: number;
  silhouette: UnitSilhouette;
  supportedStates: readonly UnitAnimationState[];
  palettes: Record<Side, UnitPalette>;
  lods: Record<UnitLod, UnitLodVisualDefinition>;
}
