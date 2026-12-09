import type { RunState } from "../model";
import { unitKinds } from "../model";
import { regimentRules as R } from "../data/regiments";
import { campaignMap } from "../campaign/routes";
import { unlockedSlots } from "../campaign/regiments";
import { regimentLevels } from "../data/regiment-levels";

const natural = (v: unknown, max = 1e9): v is number =>
  Number.isSafeInteger(v) && Number(v) >= 0 && Number(v) <= max;
export function validateRegiments(run: RunState): void {
  if (!run.regiments) {
    if (run.route || run.rewardVersion === "basic")
      throw new Error("Missing regiments");
    return;
  }
  if (
    !Array.isArray(run.regiments) ||
    run.regiments.length > 50 ||
    !natural(run.nextRegimentId) ||
    !["basic", "legacy"].includes(run.rewardVersion ?? "") ||
    !Array.isArray(run.legacyUnlockedSlots) ||
    run.legacyUnlockedSlots.some((s) => !natural(s, 49)) ||
    new Set(run.legacyUnlockedSlots).size !== run.legacyUnlockedSlots.length
  )
    throw new Error("Invalid regiment progress");
  const owners = new Map<number, string>(),
    slots = new Set<number>(),
    ids = new Set<string>();
  const roster = new Map(run.roster.map((s) => [s.id, s]));
  const leaders = new Set<number>();
  for (const r of run.regiments) {
    if (
      !r ||
      typeof r.regimentId !== "string" ||
      !/^regiment-\d+$/.test(r.regimentId) ||
      Number(r.regimentId.slice(9)) >= run.nextRegimentId ||
      ids.has(r.regimentId) ||
      !unitKinds.includes(r.kind) ||
      !natural(r.leaderId) ||
      r.leaderId >= run.nextSoldierId ||
      leaders.has(r.leaderId) ||
      roster.has(r.leaderId) ||
      typeof r.name !== "string" ||
      r.name.length > 60 ||
      !natural(r.level, 3) ||
      r.level < 1 ||
      !natural(r.killCount) ||
      r.killCount < regimentLevels[r.level as 1 | 2 | 3].minimumKills ||
      (r.level < 3 &&
        r.killCount >= regimentLevels[r.level as 1 | 2].nextLevelKills) ||
      !natural(r.capacity, R.maxMembers) ||
      r.capacity < 10 ||
      r.capacity % 5 !== 0 ||
      !natural(r.slotIndex, 49) ||
      slots.has(r.slotIndex) ||
      !unlockedSlots(run).includes(r.slotIndex) ||
      !natural(r.investedGold) ||
      !Array.isArray(r.memberSoldierIds) ||
      r.memberSoldierIds.length > r.capacity
    )
      throw new Error("Invalid regiment");
    ids.add(r.regimentId);
    leaders.add(r.leaderId);
    slots.add(r.slotIndex);
    for (const id of r.memberSoldierIds) {
      const soldier = roster.get(id);
      if (
        !natural(id) ||
        owners.has(id) ||
        !soldier ||
        soldier.kind !== r.kind ||
        soldier.regimentId !== r.regimentId
      )
        throw new Error("Invalid regiment member");
      owners.set(id, r.regimentId);
    }
  }
  if (owners.size !== run.roster.length) throw new Error("Unassigned soldier");
  validateRegimentSummary(run);
  const route = run.route;
  if (
    !route ||
    !natural(route.mapSeed, 0xffffffff) ||
    !Array.isArray(route.visitedNodeIds) ||
    new Set(route.visitedNodeIds).size !== route.visitedNodeIds.length
  )
    throw new Error("Invalid route");
  const map = campaignMap(route.mapSeed),
    byId = new Map(map.nodes.map((n) => [n.nodeId, n]));
  const current = byId.get(route.currentMapNodeId);
  const completedCurrent = !!run.result?.victory;
  const expectedVisited = run.stage + Number(completedCurrent);
  if (
    !current ||
    current.stageIndex !== run.stage - Number(run.phase === "map") ||
    route.visitedNodeIds.length !== expectedVisited ||
    (route.selectedNextNodeId !== null &&
      route.selectedNextNodeId !== current.nodeId)
  )
    throw new Error("Invalid route position");
  for (let i = 0; i < route.visitedNodeIds.length; i++) {
    const id = route.visitedNodeIds[i];
    if (
      byId.get(id)?.stageIndex !== i ||
      (i &&
        !map.edges.some(
          (e) =>
            e.fromNodeId === route.visitedNodeIds[i - 1] && e.toNodeId === id,
        ))
    )
      throw new Error("Invalid route history");
  }
  if (
    (run.phase === "map" || completedCurrent) &&
    route.visitedNodeIds.at(-1) !== current.nodeId
  )
    throw new Error("Invalid completed route");
  if (
    run.phase !== "map" &&
    run.stage > 0 &&
    !map.edges.some(
      (e) =>
        e.fromNodeId === route.visitedNodeIds[run.stage - 1] &&
        e.toNodeId === current.nodeId,
    )
  )
    throw new Error("Disconnected route");
}

function validateRegimentSummary(run: RunState): void {
  const rows = run.result?.regimentProgress;
  if (rows === undefined) return;
  if (!Array.isArray(rows) || rows.length !== run.regiments!.length)
    throw new Error("Invalid regiment summary");
  const seen = new Set<string>();
  let kills = 0,
    casualties = 0;
  for (const row of rows) {
    if (!row || typeof row !== "object")
      throw new Error("Invalid regiment summary row");
    const group = run.regiments!.find((g) => g.regimentId === row.regimentId);
    if (
      !group ||
      seen.has(row.regimentId) ||
      row.level !== group.level ||
      row.killCount !== group.killCount ||
      !natural(row.fromLevel, row.level) ||
      row.fromLevel < 1 ||
      !natural(row.kills, row.killCount) ||
      !natural(row.casualties, R.maxMembers) ||
      (row.deployedMembers !== undefined &&
        (!natural(row.deployedMembers, R.maxMembers) ||
          row.deployedMembers !==
            group.memberSoldierIds.length +
              row.casualties -
              (run.result?.recoveredRosterIds ?? []).filter((id) =>
                group.memberSoldierIds.includes(id),
              ).length)) ||
      (row.leaderDied !== undefined && typeof row.leaderDied !== "boolean")
    )
      throw new Error("Invalid regiment summary row");
    seen.add(row.regimentId);
    kills += row.kills;
    casualties += row.casualties;
  }
  if (kills > run.result!.kills || casualties !== run.result!.casualties)
    throw new Error("Invalid regiment summary totals");
}
