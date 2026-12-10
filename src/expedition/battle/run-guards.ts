import { expeditionKernel } from "./expedition-kernel";
export const { RunGuards } = expeditionKernel.runGuards;
export type RunGuards = import("../../battle-core/run-guards").RunGuards;
