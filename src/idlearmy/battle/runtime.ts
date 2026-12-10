import { createBattleKernel } from "../../battle-core/kernel";
import { idleArmyPrototypeRules } from "../data/prototype-battle-rules";

export const idleArmyRuntime = Object.freeze({
  kernel: createBattleKernel(idleArmyPrototypeRules),
});
