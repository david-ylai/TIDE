import { runUpgrades } from "../data/run-upgrades";
import { decisionTrialRules as R } from "../data/decision-trials";
import {
  eligibleUpgrades,
  canUseUpgradeNow,
  createRewardOffer,
  rewardSeed,
  type RewardPolicy,
} from "../campaign/rewards";
const ids = new Set<string>([...R.tacticalIds, ...R.genericIds]);
const catalog = runUpgrades.filter((d) => ids.has(d.id));
export const decisionRewardPolicy: RewardPolicy = {
  eligible: (run) => eligibleUpgrades(run, catalog),
  createOffer(run) {
    const eligible = eligibleUpgrades(run, catalog).filter((d) =>
      canUseUpgradeNow(d, run),
    );
    const ranked = [...eligible].sort(
      (a, b) =>
        rewardSeed(run.id + a.id, run.stage) -
        rewardSeed(run.id + b.id, run.stage),
    );
    const tactical = ranked.filter((d) =>
      (R.tacticalIds as readonly string[]).includes(d.id),
    );
    if (run.roster.some((u) => u.kind === "cavalry"))
      tactical.sort(
        (a, b) =>
          Number(b.id === "rider-reform") - Number(a.id === "rider-reform"),
      );
    const generic = ranked.filter((d) =>
      (R.genericIds as readonly string[]).includes(d.id),
    );
    const candidates = tactical.slice(0, 2).map((d) => d.id);
    for (const d of generic) if (candidates.length < 3) candidates.push(d.id);
    if (candidates.length !== 3) throw new Error("Trial reward pool exhausted");
    return { ...createRewardOffer(run, catalog), candidates };
  },
};
