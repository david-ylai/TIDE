import { troops } from "../data/balance";
import { regimentRules as R } from "../data/regiments";
import { unitKinds, type RunState, type UnitKind } from "../model";
import type { Regiment } from "../regiment-model";

export function unlockedSlots(run: RunState): number[] {
  return [
    ...new Set([
      ...R.unlockOrder.slice(0, R.unlockCounts[run.stage]),
      ...(run.legacyUnlockedSlots ?? []),
    ]),
  ];
}
export function freeSlot(run: RunState): number | undefined {
  return unlockedSlots(run).find(
    (s) => !run.regiments?.some((r) => r.slotIndex === s),
  );
}
export function initialiseRegiments(run: RunState): void {
  if (run.regiments) return;
  run.regiments = [];
  run.nextRegimentId = 0;
  for (const kind of unitKinds) {
    const members = run.roster.filter((s) => s.kind === kind);
    for (let i = 0; i < members.length; i += R.maxMembers) {
      const regimentId = `regiment-${run.nextRegimentId++}`;
      const group = members.slice(i, i + R.maxMembers);
      group.forEach((s) => {
        s.regimentId = regimentId;
      });
      run.regiments.push({
        regimentId,
        leaderId: run.nextSoldierId++,
        kind,
        name: troops[kind].name + "團",
        level: 1,
        killCount: 0,
        capacity: Math.max(
          R.initialMembers,
          Math.min(
            R.maxMembers,
            Math.ceil(group.length / R.expansionMembers) * R.expansionMembers,
          ),
        ),
        slotIndex: R.unlockOrder[run.regiments.length],
        memberSoldierIds: group.map((s) => s.id),
        investedGold: 0,
      });
    }
  }
  // Preserve oversized legacy opening armies without granting money or deleting IDs.
  run.legacyUnlockedSlots = run.regiments
    .map((r) => r.slotIndex)
    .filter(
      (s) =>
        !R.unlockOrder.slice(0, R.unlockCounts[run.stage]).includes(s as never),
    );
}
function editable(run: RunState): boolean {
  return run.phase === "preparation" && !!run.regiments;
}
export function regimentById(run: RunState, id: string): Regiment | undefined {
  return run.regiments?.find((r) => r.regimentId === id);
}
export function expansionCost(regiment: Regiment): number {
  return (
    Math.min(R.expansionMembers, R.maxMembers - regiment.capacity) *
    troops[regiment.kind].cost
  );
}
export function regimentPurchase(regiment: Regiment): {
  count: number;
  cost: number;
  capacity: number;
} {
  const count = Math.max(
    0,
    Math.min(
      R.expansionMembers,
      R.maxMembers - regiment.memberSoldierIds.length,
    ),
  );
  return {
    count,
    cost: count * troops[regiment.kind].cost,
    capacity: Math.max(
      regiment.capacity,
      Math.ceil(
        (regiment.memberSoldierIds.length + count) / R.expansionMembers,
      ) * R.expansionMembers,
    ),
  };
}
/** One atomic player transaction: fill owned space, then buy only the capacity needed. */
export function addRegimentMembers(run: RunState, id: string): boolean {
  const group = regimentById(run, id);
  if (!editable(run) || !group) return false;
  const quote = regimentPurchase(group);
  if (!quote.count || run.gold < quote.cost) return false;
  run.gold -= quote.cost;
  group.investedGold += quote.cost;
  group.capacity = quote.capacity;
  addMembers(run, group, quote.count);
  return true;
}
function addMembers(run: RunState, regiment: Regiment, count: number): void {
  for (let i = 0; i < count; i++) {
    const id = run.nextSoldierId++;
    run.roster.push({
      id,
      kind: regiment.kind,
      wounded: false,
      regimentId: regiment.regimentId,
    });
    regiment.memberSoldierIds.push(id);
  }
}
export function buyRegiment(
  run: RunState,
  kind: UnitKind,
  preferredSlot?: number,
): boolean {
  if (!editable(run) || !unitKinds.includes(kind)) return false;
  const slot = preferredSlot ?? freeSlot(run),
    cost = troops[kind].cost * R.initialMembers;
  if (
    slot === undefined ||
    !unlockedSlots(run).includes(slot) ||
    run.regiments!.some((r) => r.slotIndex === slot) ||
    run.gold < cost
  )
    return false;
  const regiment: Regiment = {
    regimentId: `regiment-${run.nextRegimentId!++}`,
    leaderId: run.nextSoldierId++,
    kind,
    name: troops[kind].name + "團",
    level: 1,
    killCount: 0,
    capacity: R.initialMembers,
    slotIndex: slot,
    memberSoldierIds: [],
    investedGold: cost,
  };
  run.gold -= cost;
  run.regiments!.push(regiment);
  addMembers(run, regiment, R.initialMembers);
  return true;
}
export function reinforceRegiment(
  run: RunState,
  id: string,
  requested: number,
): boolean {
  const r = regimentById(run, id);
  if (
    !editable(run) ||
    !r ||
    !Number.isInteger(requested) ||
    requested <= 0 ||
    requested > R.maxMembers
  )
    return false;
  const count = Math.min(requested, r.capacity - r.memberSoldierIds.length),
    cost = count * troops[r.kind].cost;
  if (!count || run.gold < cost) return false;
  run.gold -= cost;
  r.investedGold += cost;
  addMembers(run, r, count);
  return true;
}
export function expandRegiment(run: RunState, id: string): boolean {
  const r = regimentById(run, id);
  if (
    !editable(run) ||
    !r ||
    r.capacity >= R.maxMembers ||
    run.gold < expansionCost(r)
  )
    return false;
  const cost = expansionCost(r);
  run.gold -= cost;
  r.investedGold += cost;
  const count = Math.min(R.expansionMembers, R.maxMembers - r.capacity);
  r.capacity += count;
  addMembers(run, r, count);
  return true;
}
export function sellRegiment(run: RunState, id: string): boolean {
  const r = regimentById(run, id);
  if (!editable(run) || !r) return false;
  const ids = new Set(r.memberSoldierIds);
  run.roster = run.roster.filter((s) => !ids.has(s.id));
  run.regiments = run.regiments!.filter((g) => g !== r);
  run.gold += Math.floor(r.investedGold * R.refundRate);
  return true;
}
export function moveRegiment(run: RunState, id: string, slot: number): boolean {
  const r = regimentById(run, id);
  if (
    !editable(run) ||
    !r ||
    !Number.isInteger(slot) ||
    !unlockedSlots(run).includes(slot)
  )
    return false;
  const other = run.regiments!.find((g) => g.slotIndex === slot);
  if (other) other.slotIndex = r.slotIndex;
  r.slotIndex = slot;
  return true;
}
