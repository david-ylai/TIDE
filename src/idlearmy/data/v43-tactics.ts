import { snapshotBattleConfiguration } from "../battle/runtime";
import { v43UnitTrial } from "./v43-configurations";
import type { SoldierAI } from "../../battle-core/rules";
import { tacticalParameters } from "./tactical-parameters";

export const v43TacticsTrial=snapshotBattleConfiguration({...v43UnitTrial,
  version:"playtest-v43-tactics-1-140",rulesVersion:"v4-role-tactics-playtest-1",tactics:tacticalParameters});

export const v43B1BearingTrial=snapshotBattleConfiguration({...v43TacticsTrial,
  version:"playtest-v43-tactics-b1-bearing-140",rulesVersion:"v4-role-tactics-bearing-trial-1",
  tactics:{...tacticalParameters,deploymentBearing:true}});
export const v43B1Trial=snapshotBattleConfiguration({...v43TacticsTrial,
  version:"playtest-v43-tactics-b1-140",rulesVersion:"v4-role-tactics-reengage-1",
  tactics:{...tacticalParameters,mountedNeighbourBearing:true}});

// Explicit test profiles only. No change to the campaign's B.1 default.
const impact = { bonus: 30, second: .75, ticks: 6, stun: 3 };
export function soldierTrial(ai: SoldierAI) {
  const key = [ai.flank, ai.recovery, ai.intercept, !!ai.impact, ai.coordination, ai.relief].map(Number).join("");
  const version = (ai.integrated ? "v43-soldiers-2-" : "v43-soldiers-1-") + key;
  return snapshotBattleConfiguration({
    ...v43B1Trial, version, rulesVersion: version,
    rules: { ...v43B1Trial.rules, soldierAI: ai },
  });
}
export const soldierAIProfiles = Array.from({ length: 6 }, (_, i) => soldierTrial({
  flank: true, recovery: i >= 1, intercept: i >= 2, ...(i >= 3 ? { impact } : {}),
  coordination: i >= 4, relief: i >= 5,
}));
export const step07Trial = soldierAIProfiles[5];
export const step08Trial = soldierTrial({ ...step07Trial.rules.soldierAI!, integrated: true });
