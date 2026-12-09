import type { RunState } from "../model";
import type { RewardOffer, RunUpgradeDefinition } from "../run-upgrade-model";
import { rewardRules as R, runUpgrades } from "../data/run-upgrades";
import { basicUpgrades } from "../data/basic-upgrades";

export interface RewardPolicy {
  createOffer(run: RunState): RewardOffer;
  eligible(run: RunState): RunUpgradeDefinition[];
}

export function rewardSeed(id: string, stage: number): number {
  let hash = 2166136261;
  for (const char of `${id}:${stage}`)
    hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return hash >>> 0;
}
export function eligibleUpgrades(
  run: Pick<RunState, "hero" | "runUpgrades" | "rewardVersion">,
  catalog = run.rewardVersion === "basic" ? basicUpgrades : runUpgrades,
): RunUpgradeDefinition[] {
  return catalog.filter(
    (d) =>
      (run.runUpgrades[d.id] ?? 0) < d.maxStacks &&
      d.prerequisites.every((id) => (run.runUpgrades[id] ?? 0) > 0) &&
      !d.exclusions.some((id) => (run.runUpgrades[id] ?? 0) > 0) &&
      !catalog.some(
        (other) =>
          (run.runUpgrades[other.id] ?? 0) > 0 &&
          other.exclusions.includes(d.id),
      ) &&
      d.tags.every(
        (tag) =>
          !["warrior", "ranger", "mage"].includes(tag) || tag === run.hero,
      ),
  );
}
export function canUseUpgradeNow(
  d: RunUpgradeDefinition,
  run: Pick<RunState, "hero" | "roster">,
): boolean {
  const matches = (tag: RunUpgradeDefinition["tags"][number]) =>
    tag === "army" ||
    tag === run.hero ||
    run.roster.some((u) => u.kind === tag);
  return d.effects.some((e) => e.type === "auraRule" && e.rule === "combined")
    ? d.tags.every(matches)
    : d.tags.some(matches);
}
export function createRewardOffer(
  run: RunState,
  catalog = run.rewardVersion === "basic" ? basicUpgrades : runUpgrades,
): RewardOffer {
  const seed = rewardSeed(run.id, run.stage);
  let state = seed;
  const random = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return (state + 1) / 4294967297;
  };
  const owns = (d: RunUpgradeDefinition) => canUseUpgradeNow(d, run);
  const ranked = eligibleUpgrades(run, catalog)
    .map((d) => ({
      d,
      score:
        -Math.log(random()) /
        ((owns(d) ? R.ownedWeight : R.absentWeight) *
          (d.rarity === "rare" ? R.rareWeight : 1)),
    }))
    .sort((a, b) => a.score - b.score || a.d.id.localeCompare(b.d.id));
  let candidates = ranked.slice(0, R.choices).map(({ d }) => d.id);
  if (!candidates.some((id) => owns(catalog.find((d) => d.id === id)!))) {
    const useful = ranked.find(({ d }) => owns(d));
    if (useful) candidates[candidates.length - 1] = useful.d.id;
  }
  for (const id of R.genericIds) {
    if (candidates.length >= R.choices) break;
    if (
      !candidates.includes(id) &&
      eligibleUpgrades(run).some((d) => d.id === id)
    )
      candidates.push(id);
  }
  candidates =
    run.rewardVersion === "basic"
      ? basicUpgrades.map((d) => d.id)
      : [...new Set(candidates)];
  if (candidates.length !== R.choices)
    throw new Error("No valid reward fallback");
  const settlementId = `${run.id}:stage:${run.stage}`;
  return {
    seed,
    settlementId,
    offerId: `${settlementId}:reward`,
    stage: run.stage,
    candidates,
    selectedId: null,
    ownedKinds: [...new Set(run.roster.map((u) => u.kind))].sort(),
  };
}
export function selectRunUpgrade(
  run: RunState,
  offerId: string,
  upgradeId: string,
  policy?: RewardPolicy,
): boolean {
  const offer = run.pendingOffer;
  if (
    run.phase !== "reward" ||
    !offer ||
    offer.offerId !== offerId ||
    offer.selectedId !== null ||
    !offer.candidates.includes(upgradeId) ||
    !(policy?.eligible(run) ?? eligibleUpgrades(run)).some(
      (d) => d.id === upgradeId,
    )
  )
    return false;
  run.runUpgrades[upgradeId] = (run.runUpgrades[upgradeId] ?? 0) + 1;
  run.rewardHistory.push({
    ...offer,
    candidates: [...offer.candidates],
    selectedId: upgradeId,
  });
  run.pendingOffer = null;
  run.stage++;
  run.phase = run.route ? "map" : "preparation";
  run.result = null;
  return true;
}
