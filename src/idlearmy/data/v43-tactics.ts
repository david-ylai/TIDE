import { snapshotBattleConfiguration } from "../battle/runtime";
import { v43UnitTrial } from "./v43-configurations";
import { tacticalParameters, soldierPresets, integratedPreset, type SoldierAI } from "../../battle-core/soldier-ai/ai-config";

export const v43TacticsTrial=snapshotBattleConfiguration({...v43UnitTrial,
  version:"playtest-v43-tactics-1-140",rulesVersion:"v4-role-tactics-playtest-1",tactics:tacticalParameters});

export const v43B1BearingTrial=snapshotBattleConfiguration({...v43TacticsTrial,
  version:"playtest-v43-tactics-b1-bearing-140",rulesVersion:"v4-role-tactics-bearing-trial-1",
  tactics:{...tacticalParameters,deploymentBearing:true}});
export const v43B1Trial=snapshotBattleConfiguration({...v43TacticsTrial,
  version:"playtest-v43-tactics-b1-140",rulesVersion:"v4-role-tactics-reengage-1",
  tactics:{...tacticalParameters,mountedNeighbourBearing:true}});

// Explicit test profiles only. No change to the campaign's B.1 default.
export function soldierTrial(ai: SoldierAI) {
  const key = [ai.flank, ai.recovery, ai.intercept, !!ai.impact, ai.coordination, ai.relief].map(Number).join("");
  const version = (ai.attackBatch ? "v43-soldiers-48-volley-" : ai.movementSnapshot ? "v43-soldiers-47-snapshot-" : ai.bowVariant ? "v43-soldiers-46-"+ai.bowVariant+"-" : ai.bowCover ? "v43-soldiers-45-" : ai.bowRanks ? "v43-soldiers-44-" : ai.bowPreview ? "v43-soldiers-43-" : ai.bowSlots ? "v43-soldiers-42-" : ai.bowApproach ? "v43-soldiers-41-" : ai.spearFacing ? "v43-soldiers-40-" : ai.mountedFocus ? "v43-soldiers-39-" : ai.mountedHandoff ? "v43-soldiers-38-" : ai.mountedRoutes ? "v43-soldiers-37-" : ai.mountedContinuity ? "v43-soldiers-36-" : ai.pursuitRecovery ? "v43-soldiers-35-" : ai.forwardTransit ? "v43-soldiers-34-" : ai.closingStrike ? "v43-soldiers-33-" : ai.stableApproach ? "v43-soldiers-32-" : ai.continuousRunup ? "v43-soldiers-31-" : ai.rollingTurn ? "v43-soldiers-30-" : ai.mountedReentry ? "v43-soldiers-29-" : ai.steadyCourse ? "v43-soldiers-28-" : ai.coordinatedPursuit ? "v43-soldiers-27-" : ai.shieldSupport ? "v43-soldiers-26-" : ai.pikeInterception ? "v43-soldiers-25-" : ai.breakthrough ? "v43-soldiers-24-" : ai.contactBatch ? "v43-soldiers-23-" : ai.momentumControl ? "v43-soldiers-22-" : ai.momentumImpact ? "v43-soldiers-21-" : ai.momentumRunup ? "v43-soldiers-20-" : ai.simultaneousCharge ? "v43-soldiers-19-" : ai.pairedCharge ? "v43-soldiers-18-" : ai.pairedFront==="fast" ? "v43-soldiers-17-" : ai.pairedFront==="standard" ? "v43-soldiers-16-" : ai.frontSchedule ? "v43-soldiers-15-" : ai.mountedRecovery ? "v43-soldiers-14-" : ai.battleRecovery ? "v43-soldiers-13-" : ai.armyAllocation ? "v43-soldiers-12-" : ai.chargeWaves ? "v43-soldiers-11-" : ai.cavalryLanes ? "v43-soldiers-10-" : ai.envelopment ? "v43-soldiers-9-" : ai.frontRank ? "v43-soldiers-8-" : ai.arbitration ? "v43-soldiers-7-" : ai.distribution ? "v43-soldiers-6-" : ai.dynamicTargeting ? "v43-soldiers-5-" : ai.globalPursuit ? "v43-soldiers-4-" : ai.movingIntercept ? "v43-soldiers-3-" : ai.integrated ? "v43-soldiers-2-" : "v43-soldiers-1-") + key;
  return snapshotBattleConfiguration({
    ...v43B1Trial, version, rulesVersion: version,
    rules: { ...v43B1Trial.rules, soldierAI: ai },
  });
}
export const soldierAIProfiles = soldierPresets.map(soldierTrial);
export const step07Trial = soldierAIProfiles[5];
export const step08Trial = soldierTrial(integratedPreset);
export const step086Trial = soldierTrial({ ...integratedPreset, movingIntercept: true });
export const step087Trial = soldierTrial({ ...integratedPreset, movingIntercept: true, globalPursuit: true });
export const step088Trial = soldierTrial({ ...integratedPreset, movingIntercept: true, globalPursuit: true, dynamicTargeting: true });
export const step089Trial = soldierTrial({ ...step088Trial.rules.soldierAI!, distribution: true });
export const step0810BTrial = soldierTrial({ ...step089Trial.rules.soldierAI!, arbitration: true });
export const step0810CTrial = soldierTrial({ ...step0810BTrial.rules.soldierAI!, frontRank: true });
export const step0810DTrial = soldierTrial({ ...step0810CTrial.rules.soldierAI!, envelopment: true });
export const step0810ETrial = soldierTrial({ ...step0810DTrial.rules.soldierAI!, cavalryLanes: true });
export const step0810FTrial = soldierTrial({ ...step0810ETrial.rules.soldierAI!, chargeWaves: true });
export const step0810GTrial = soldierTrial({ ...step0810FTrial.rules.soldierAI!, armyAllocation: true });
export const step0810HTrial = soldierTrial({ ...step0810GTrial.rules.soldierAI!, battleRecovery: true });
export const step0811CTrial = soldierTrial({ ...step0810HTrial.rules.soldierAI!, mountedRecovery: true });
export const step0811ETrial = soldierTrial({ ...step0811CTrial.rules.soldierAI!, frontSchedule: true });
export const step0811FTrial = soldierTrial({ ...step0811ETrial.rules.soldierAI!, pairedFront: "standard" });
export const step0811FFastTrial = soldierTrial({ ...step0811ETrial.rules.soldierAI!, pairedFront: "fast" });
export const step0811FContactTrial = soldierTrial({ ...step0811FTrial.rules.soldierAI!, pairedCharge: true });
export const step0811GTrial = soldierTrial({ ...step0811FTrial.rules.soldierAI!, simultaneousCharge: true });
export const step0811HBTrial = soldierTrial({ ...step0811GTrial.rules.soldierAI!, momentumRunup:true });
export const step0811HCTrial = soldierTrial({ ...step0811HBTrial.rules.soldierAI!, momentumImpact:true });
export const step0811HDTrial = soldierTrial({ ...step0811HCTrial.rules.soldierAI!, momentumControl:true });
export const step0811HETrial = soldierTrial({ ...step0811HDTrial.rules.soldierAI!, contactBatch:true });
export const step0811HHTrial = soldierTrial({ ...step0811HETrial.rules.soldierAI!, breakthrough:true });
export const step0811HFTrial = soldierTrial({ ...step0811HHTrial.rules.soldierAI!, pikeInterception:true });
export const step0811HGTrial = soldierTrial({ ...step0811HFTrial.rules.soldierAI!, shieldSupport:true });
export const step0811CoordTrial = soldierTrial({ ...step0811HGTrial.rules.soldierAI!, coordinatedPursuit:true });
export const step0811CourseTrial = soldierTrial({ ...step0811CoordTrial.rules.soldierAI!, steadyCourse:true });
export const step0902ReentryTrial = soldierTrial({ ...step0811CourseTrial.rules.soldierAI!, mountedReentry:true });
export const step0902TurnTrial = soldierTrial({ ...step0902ReentryTrial.rules.soldierAI!, rollingTurn:true });
export const step0902RunupTrial = soldierTrial({ ...step0902TurnTrial.rules.soldierAI!, continuousRunup:true });
export const step0902ApproachTrial = soldierTrial({ ...step0902RunupTrial.rules.soldierAI!, stableApproach:true });
export const step0902StrikeTrial = soldierTrial({ ...step0902ApproachTrial.rules.soldierAI!, closingStrike:true });
export const step0902TransitTrial = soldierTrial({ ...step0902StrikeTrial.rules.soldierAI!, forwardTransit:true });
export const step0902RecoveryTrial = soldierTrial({ ...step0902TransitTrial.rules.soldierAI!, pursuitRecovery:true });
export const step0902ContinuityTrial = soldierTrial({ ...step0902RecoveryTrial.rules.soldierAI!, mountedContinuity:true });
export const step0902RoutesTrial = soldierTrial({ ...step0902ContinuityTrial.rules.soldierAI!, mountedRoutes:true });
export const step0902HandoffTrial = soldierTrial({ ...step0902RoutesTrial.rules.soldierAI!, mountedHandoff:true });
export const step0902FocusTrial = soldierTrial({ ...step0902HandoffTrial.rules.soldierAI!, mountedFocus:true });
export const step0902SpearTrial = soldierTrial({ ...step0902FocusTrial.rules.soldierAI!, spearFacing:true });
export const step0902BowTrial = soldierTrial({ ...step0902SpearTrial.rules.soldierAI!, bowApproach:true });
export const step0902SlotsTrial = soldierTrial({ ...step0902BowTrial.rules.soldierAI!, bowSlots:true });
export const step0902PreviewTrial = soldierTrial({ ...step0902SlotsTrial.rules.soldierAI!, bowPreview:true });
export const step0902RanksTrial = soldierTrial({ ...step0902PreviewTrial.rules.soldierAI!, bowRanks:true });
export const step0902CoverTrial = soldierTrial({ ...step0902RanksTrial.rules.soldierAI!, bowCover:true });

// Independent V44 switches. V45 remains the reference with all three enabled.
const bowTrial = (bowVariant: NonNullable<SoldierAI["bowVariant"]>) =>
  soldierTrial({...step0902RanksTrial.rules.soldierAI!,bowVariant});
export const step0902Variants = {
  lane:bowTrial("lane"), assist:bowTrial("assist"), both:bowTrial("both"),
  hold:bowTrial("hold"), laneHold:bowTrial("laneHold"), assistHold:bowTrial("assistHold"),
};

// C.6 selection, not the campaign default.
export const step0902StableTrial = step0902Variants.hold;

// Opt-in order fairness experiment. Keep V46 available for replay comparisons.
export const step0903SnapshotTrial = soldierTrial({
  ...step0902StableTrial.rules.soldierAI!, movementSnapshot:true,
});

export const step0903AttackTrial = soldierTrial({
  ...step0903SnapshotTrial.rules.soldierAI!, attackBatch:true,
});
