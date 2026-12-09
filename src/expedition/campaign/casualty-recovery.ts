import type { RunState } from "../model";
import { regimentRules as R } from "../data/regiments";

/** Select original IDs deterministically; never create soldiers during settlement. */
export function recoverRegimentCasualties(
  run: RunState,
  dead: ReadonlySet<number>,
): number[] {
  const recovered = new Set<number>();
  for (const regiment of run.regiments ?? []) {
    const fallen = regiment.memberSoldierIds
      .filter((id) => dead.has(id))
      .sort((a, b) => a - b);
    for (const id of fallen.slice(
      0,
      Math.round(fallen.length * R.casualtyRecovery),
    ))
      recovered.add(id);
    regiment.memberSoldierIds = regiment.memberSoldierIds.filter(
      (id) => !dead.has(id) || recovered.has(id),
    );
  }
  run.roster = run.roster.filter((s) => !dead.has(s.id) || recovered.has(s.id));
  for (const s of run.roster) s.wounded = recovered.has(s.id);
  return [...recovered].sort((a, b) => a - b);
}
