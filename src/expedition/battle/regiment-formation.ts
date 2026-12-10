import { expeditionKernel } from "./expedition-kernel";
export const { RegimentFormation } = expeditionKernel.regimentFormation;
export type RegimentFormation = import("../../battle-core/regiment-formation").RegimentFormation;
export type { RegimentCommand, FormationCommandPlanner } from "../../battle-core/regiment-formation";
