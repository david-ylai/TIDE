import { expeditionKernel } from "./expedition-kernel";
export const { createBattleSessionId, tickAtTime, dueTick, isEffectActive } = expeditionKernel.timing;
export type { TimedBattleEffect } from "../../battle-core/timing";
