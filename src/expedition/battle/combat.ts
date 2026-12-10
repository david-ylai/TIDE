import { expeditionKernel } from "./expedition-kernel";
export const { CombatSystem } = expeditionKernel.combat;
export type CombatSystem = import("../../battle-core/combat").CombatSystem;
export { isBracedAgainst } from "./charge";
