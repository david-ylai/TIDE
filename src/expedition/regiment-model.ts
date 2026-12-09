import type { Point, TerrainKind, UnitKind } from "./model";

export interface Regiment {
  regimentId: string;
  leaderId: number;
  kind: UnitKind;
  name: string;
  /** Leader rank and shared equipment tier; ordinary members have no personal level. */
  level: number;
  killCount: number;
  capacity: number;
  slotIndex: number;
  memberSoldierIds: number[];
  investedGold: number;
}
export interface CampaignRouteState {
  currentMapNodeId: string;
  selectedNextNodeId: string | null;
  visitedNodeIds: string[];
  mapSeed: number;
}
export interface CampaignMapNode extends Point {
  nodeId: string;
  stageIndex: number;
  chapterIndex: number;
  terrainId: TerrainKind;
  enemyVariantId: string;
  rewardModifier: number;
}
export interface CampaignMapEdge {
  fromNodeId: string;
  toNodeId: string;
}
