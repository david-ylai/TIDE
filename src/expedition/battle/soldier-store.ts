import { expeditionKernel } from "./expedition-kernel";
export const { SoldierStore } = expeditionKernel.soldierStore;
export type SoldierStore = import("../../battle-core/soldier-store").SoldierStore;
export type { HealthChange } from "../../battle-core/soldier-store";
