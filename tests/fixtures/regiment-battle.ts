import {
  newProgress,
  newRegimentRun,
  battleSetup,
} from "../../src/expedition/campaign/progress";
import { initialiseRegiments } from "../../src/expedition/campaign/regiments";
import { battlefields } from "../../src/expedition/data/battlefields";
import type {
  Deployment,
  BattleSetup,
  UnitKind,
} from "../../src/expedition/model";

export function regimentBattle(
  friendly: Deployment[],
  enemies: Deployment[],
  terrain: BattleSetup["terrain"] = "plains",
): BattleSetup {
  const r = newRegimentRun(
    newProgress().profile,
    "warrior",
    "regiment-fixture",
  );
  r.stage = 14;
  r.regiments = undefined;
  r.roster = friendly.flatMap((g) =>
    Array.from({ length: g.count }, () => ({
      id: 0,
      kind: g.kind,
      wounded: false,
    })),
  );
  r.roster.forEach((u, i) => (u.id = i));
  r.nextSoldierId = r.roster.length;
  initialiseRegiments(r);
  const slots: Record<UnitKind, number[]> = {
    infantry: [4, 5, 3, 6, 2, 7, 1, 8, 0, 9],
    spearman: [14, 15, 13, 16, 12, 17, 11, 18, 10, 19],
    archer: [24, 25, 23, 26, 22, 27, 21, 28, 20, 29],
    cavalry: [0, 9, 10, 19, 30, 39, 40, 49],
  };
  const used = new Set<number>();
  for (const g of r.regiments!) {
    const slot =
      slots[g.kind].find((s) => !used.has(s)) ??
      Array.from({ length: 50 }, (_, i) => i).find((s) => !used.has(s))!;
    g.slotIndex = slot;
    used.add(slot);
  }
  return {
    ...battleSetup(r),
    world: battlefields.expedition,
    terrain,
    highlandId: undefined,
    enemies,
    enemyEliteCount: 0,
  };
}
