import { expeditionKernel } from "./expedition-kernel";
export const { BattleEvents, observeDamageFacts } = expeditionKernel.events;
export type BattleEvents = import("../../battle-core/events").BattleEvents;
export { PresentationCursor } from "../../battle-core/presentation-cursor";
export type { GameplayEvent } from "../../battle-core/events";
export { BattleStatistics } from "../../battle-core/events";
