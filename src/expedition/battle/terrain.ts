import { expeditionKernel } from "./expedition-kernel";
export const { BattleTerrain } = expeditionKernel.terrain;
export type BattleTerrain = import("../../battle-core/terrain").BattleTerrain;
