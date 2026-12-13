import { snapshotBattleConfiguration } from "../battle/runtime";
import { v43UnitTrial } from "./v43-configurations";
import { tacticalParameters } from "./tactical-parameters";

export const v43TacticsTrial=snapshotBattleConfiguration({...v43UnitTrial,
  version:"playtest-v43-tactics-1-140",rulesVersion:"v4-role-tactics-playtest-1",tactics:tacticalParameters});

export const v43B1BearingTrial=snapshotBattleConfiguration({...v43TacticsTrial,
  version:"playtest-v43-tactics-b1-bearing-140",rulesVersion:"v4-role-tactics-bearing-trial-1",
  tactics:{...tacticalParameters,deploymentBearing:true}});
export const v43B1Trial=snapshotBattleConfiguration({...v43TacticsTrial,
  version:"playtest-v43-tactics-b1-140",rulesVersion:"v4-role-tactics-reengage-1",
  tactics:{...tacticalParameters,mountedNeighbourBearing:true}});
