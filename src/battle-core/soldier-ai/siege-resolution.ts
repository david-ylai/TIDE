import { soldierTickRate } from "./ai-config";

export const siegeLimitTicks = 90 * soldierTickRate;
export type SiegeResult = Readonly<{
  winner: "attacker" | "defender";
  reason: "elimination" | "timeLimit";
  simultaneous: boolean;
  elapsedTicks: number;
}>;

// Both counts must come from the same post-damage snapshot, including living siege engines.
export function resolveSiege(elapsedTicks:number, attackers:number, defenders:number): SiegeResult | undefined {
  if (![elapsedTicks,attackers,defenders].every(n=>Number.isSafeInteger(n) && n>=0))
    throw new RangeError("Invalid siege totals");
  if (!attackers || !defenders) return Object.freeze({
    winner:attackers ? "attacker" : "defender",reason:"elimination",simultaneous:!attackers && !defenders,elapsedTicks
  });
  if (elapsedTicks>=siegeLimitTicks)
    return Object.freeze({winner:"defender",reason:"timeLimit",simultaneous:false,elapsedTicks});
}
