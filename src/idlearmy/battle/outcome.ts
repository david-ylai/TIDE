import type { BattleArmy } from "./deployment";
import type {
  BattleEndReason,
  BattleOutcome,
  BattlePolicies,
  RemainingUnitPower,
} from "./contracts";

const prototypeRemainingPower: RemainingUnitPower = ({ basePower, hp, maxHp }) =>
  basePower * (hp / maxHp);

export function remainingPower(army: BattleArmy, evaluate = prototypeRemainingPower): number {
  let power = 0;
  // Accumulate in deployment order even when the public roster is reordered.
  const formations = [...army.formations].sort((a,b) => a.officer.id - b.officer.id);
  for (const formation of formations)
    for (const unit of formation.units)
      if (unit.hp > 0) {
        const value = evaluate({ basePower: unit.basePower, hp: unit.hp, maxHp: unit.stats.hp });
        if (!Number.isFinite(value) || value < 0) throw new Error("Invalid remaining unit power");
        power += value;
        if (!Number.isFinite(power)) throw new Error("Invalid total remaining power");
      }
  return power;
}

export function settleArmyBattle(
  armies: readonly [BattleArmy, BattleArmy],
  alive: readonly number[],
  seconds: number,
  timedOut: boolean,
  policies: Pick<BattlePolicies, "stopOnElimination" | "resolveTie" | "remainingUnitPower">,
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
    remainingPower(armies[0], policies.remainingUnitPower),
    remainingPower(armies[1], policies.remainingUnitPower),
  ] as const);
  const scores = earlyElimination ? alive : powers;
  const decision =
    scores[0] === scores[1]
      ? (policies.resolveTie?.(reason) ?? "unresolved")
      : scores[0] > scores[1]
        ? 0
        : 1;
  if (decision !== 0 && decision !== 1 && decision !== "draw" && decision !== "unresolved")
    throw new Error("Invalid battle tie resolution");
  return Object.freeze({
    reason,
    resolution: typeof decision === "number" ? "winner" : decision,
    winnerArmyId: typeof decision === "number" ? armies[decision].id : null,
    remainingPower: powers,
    seconds,
  });
}
