import type { BattleArmy } from "./deployment";
import type {
  BattleEndReason,
  BattleOutcome,
  BattlePolicies,
} from "./contracts";

export function remainingPower(army: BattleArmy): number {
  let power = 0;
  for (const formation of army.formations)
    for (const unit of formation.units)
      if (unit.hp > 0) power += unit.basePower * (unit.hp / unit.stats.hp);
  return power;
}

export function settleArmyBattle(
  armies: readonly [BattleArmy, BattleArmy],
  alive: readonly number[],
  seconds: number,
  timedOut: boolean,
  policies: Pick<BattlePolicies, "stopOnElimination" | "resolveTie">,
): BattleOutcome | null {
  const earlyElimination =
    !timedOut &&
    policies.stopOnElimination &&
    (alive[0] === 0 || alive[1] === 0);
  if (!earlyElimination && !timedOut) return null;
  const reason: BattleEndReason = earlyElimination
    ? "elimination"
    : "timeLimit";
  const powers = Object.freeze([
    remainingPower(armies[0]),
    remainingPower(armies[1]),
  ] as const);
  const scores = earlyElimination ? alive : powers;
  const decision =
    scores[0] === scores[1]
      ? (policies.resolveTie?.(reason) ?? "unresolved")
      : scores[0] > scores[1]
        ? 0
        : 1;
  return Object.freeze({
    reason,
    resolution: typeof decision === "number" ? "winner" : decision,
    winnerArmyId: typeof decision === "number" ? armies[decision].id : null,
    remainingPower: powers,
    seconds,
  });
}
