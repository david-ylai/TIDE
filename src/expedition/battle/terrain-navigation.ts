import { expeditionKernel } from "./expedition-kernel";
export const { segmentInterval, TerrainNavigation } = expeditionKernel.terrainNavigation;
export type TerrainNavigation = import("../../battle-core/terrain-navigation").TerrainNavigation;
