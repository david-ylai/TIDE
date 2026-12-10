import { expeditionKernel } from "./expedition-kernel";
export const { SpatialIndex } = expeditionKernel.spatialIndex;
export type SpatialIndex = import("../../battle-core/spatial-index").SpatialIndex;
