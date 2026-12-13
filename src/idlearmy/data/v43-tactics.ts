import { snapshotBattleConfiguration } from "../battle/runtime";
import { v43UnitTrial } from "./v43-configurations";
import { tacticalParameters } from "./tactical-parameters";

export const v43TacticsTrial=snapshotBattleConfiguration({...v43UnitTrial,
  version:"playtest-v43-tactics-1-140",rulesVersion:"v4-role-tactics-playtest-1",tactics:tacticalParameters});
