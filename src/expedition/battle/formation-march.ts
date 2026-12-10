import { expeditionKernel } from "./expedition-kernel";
export const { advanceRegimentSquads, FormationMarch } = expeditionKernel.formationMarch;
export type FormationMarch = import("../../battle-core/formation-march").FormationMarch;
