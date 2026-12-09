import type { BattleResult, RunState } from "../model";
import { regimentLevels as levels } from "../data/regiment-levels";
export function commitRegimentResult(
  run: RunState,
  result: BattleResult,
): boolean {
  const rows = result.regimentProgress;
  if (!rows) return true;
  const groups = run.regiments;
  if (!groups || rows.length !== groups.length) return false;
  const ids = new Set<string>();
  let kills = 0,
    casualties = 0;
  for (const row of rows) {
    const g = groups.find((v) => v.regimentId === row.regimentId);
    const level =
      row.killCount >= levels[3].minimumKills
        ? 3
        : row.killCount >= levels[2].minimumKills
          ? 2
          : 1;
    if (
      !g ||
      ids.has(row.regimentId) ||
      !Number.isSafeInteger(row.killCount) ||
      row.killCount < g.killCount ||
      row.kills !== row.killCount - g.killCount ||
      row.level !== level ||
      row.fromLevel !== g.level ||
      !Number.isInteger(row.casualties) ||
      row.casualties < 0 ||
      row.casualties > g.memberSoldierIds.length ||
      row.casualties !==
        g.memberSoldierIds.filter((id) => result.deadRosterIds.includes(id))
          .length ||
      (row.deployedMembers !== undefined &&
        row.deployedMembers !== g.memberSoldierIds.length)
    )
      return false;
    ids.add(row.regimentId);
    kills += row.kills;
    casualties += row.casualties;
  }
  if (kills > result.kills || casualties !== result.casualties) return false;
  for (const row of rows) {
    const g = groups.find((v) => v.regimentId === row.regimentId)!;
    g.level = row.level;
    g.killCount = row.killCount;
  }
  return true;
}
