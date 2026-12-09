import {
  createRewardOffer,
  eligibleUpgrades,
  type RewardPolicy,
} from "../campaign/rewards";
import { unitKinds, type RunState } from "../model";
import type { RewardOffer, RunUpgradeStacks } from "../run-upgrade-model";

export function validateRunRewards(run: RunState, policy?: RewardPolicy): void {
  if (
    !run.runUpgrades ||
    typeof run.runUpgrades !== "object" ||
    Array.isArray(run.runUpgrades) ||
    !Array.isArray(run.rewardHistory) ||
    !Number.isInteger(run.rewardStartStage) ||
    run.rewardStartStage < 0 ||
    run.rewardStartStage > run.stage ||
    run.rewardHistory.length !== run.stage - run.rewardStartStage
  )
    throw new Error("Invalid reward progress");
  const stacks: RunUpgradeStacks = {};
  const validate = (offer: RewardOffer, stage: number, selected: boolean) => {
    if (
      !offer ||
      !Array.isArray(offer.ownedKinds) ||
      offer.ownedKinds.some((kind) => !unitKinds.includes(kind)) ||
      new Set(offer.ownedKinds).size !== offer.ownedKinds.length ||
      !Array.isArray(offer.candidates) ||
      offer.candidates.length !== 3
    )
      throw new Error("Invalid reward offer");
    const snapshot = {
      ...run,
      stage,
      runUpgrades: stacks,
      roster: offer.ownedKinds.map((kind, id) => ({
        id,
        kind,
        wounded: false,
      })),
    };
    const expected =
      policy?.createOffer(snapshot) ?? createRewardOffer(snapshot);
    if (
      offer.stage !== stage ||
      offer.offerId !== expected.offerId ||
      offer.settlementId !== expected.settlementId ||
      offer.seed !== expected.seed ||
      JSON.stringify(offer.candidates) !==
        JSON.stringify(expected.candidates) ||
      (selected
        ? typeof offer.selectedId !== "string" ||
          !offer.candidates.includes(offer.selectedId) ||
          !(policy?.eligible(snapshot) ?? eligibleUpgrades(snapshot)).some(
            (d) => d.id === offer.selectedId,
          )
        : offer.selectedId !== null)
    )
      throw new Error("Invalid reward identity");
    if (selected)
      stacks[offer.selectedId!] = (stacks[offer.selectedId!] ?? 0) + 1;
  };
  run.rewardHistory.forEach((offer, i) =>
    validate(offer, run.rewardStartStage + i, true),
  );
  const keys = Object.keys(stacks).sort();
  if (
    JSON.stringify(Object.keys(run.runUpgrades).sort()) !==
      JSON.stringify(keys) ||
    keys.some((id) => run.runUpgrades[id] !== stacks[id])
  )
    throw new Error("Invalid upgrade stacks");
  const needsOffer =
    (run.phase === "result" || run.phase === "reward") &&
    run.result?.victory &&
    !run.banked;
  if (needsOffer) {
    validate(run.pendingOffer!, run.stage, false);
    if (
      JSON.stringify(run.pendingOffer!.ownedKinds) !==
      JSON.stringify([...new Set(run.roster.map((u) => u.kind))].sort())
    )
      throw new Error("Invalid reward roster snapshot");
  } else if (run.pendingOffer !== null || run.phase === "reward")
    throw new Error("Invalid reward phase");
}
