import { it, expect } from "vitest";
import {
  newProgress,
  newRegimentRun,
} from "../src/expedition/campaign/progress";
import {
  regimentPurchase,
  addRegimentMembers,
} from "../src/expedition/campaign/regiments";
import { troops } from "../src/expedition/data/balance";
import { migrateExpeditionSave } from "../src/expedition/platform/storage";

it("fills existing space and expands only the needed capacity atomically", () => {
  const p = newProgress();
  p.run = newRegimentRun(p.profile, "warrior", "five");
  const r = p.run,
    g = r.regiments![1];
  r.gold = 1000;
  g.level = 2;
  g.killCount = 20;
  const gold = r.gold,
    ids = [...g.memberSoldierIds];
  expect(g.memberSoldierIds).toHaveLength(8);
  expect(g.capacity).toBe(10);
  expect(regimentPurchase(g)).toEqual({
    count: 5,
    cost: 5 * troops[g.kind].cost,
    capacity: 15,
  });
  expect(addRegimentMembers(r, g.regimentId)).toBe(true);
  expect(g.memberSoldierIds).toHaveLength(13);
  expect(g.capacity).toBe(15);
  expect(r.gold).toBe(gold - 5 * troops[g.kind].cost);
  expect(g.memberSoldierIds.slice(0, 8)).toEqual(ids);
  expect(g.level).toBe(2);
  expect(g.killCount).toBe(20);
  expect(migrateExpeditionSave(p).run).toEqual(r);
});
it("charges only the remaining people up to fifty, and rejects poor or battle purchases without mutation", () => {
  const r = newRegimentRun(newProgress().profile, "mage", "fifty");
  r.gold = 100000;
  const g = r.regiments![0];
  while (g.memberSoldierIds.length < 49) addRegimentMembers(r, g.regimentId);
  expect(g.memberSoldierIds).toHaveLength(49);
  expect(regimentPurchase(g).count).toBe(1);
  const gold = r.gold;
  expect(addRegimentMembers(r, g.regimentId)).toBe(true);
  expect(g.memberSoldierIds).toHaveLength(50);
  expect(r.gold).toBe(gold - troops[g.kind].cost);
  const full = structuredClone(r);
  expect(addRegimentMembers(r, g.regimentId)).toBe(false);
  expect(r).toEqual(full);
  const other = r.regiments![1];
  r.gold = 0;
  const poor = structuredClone(r);
  expect(addRegimentMembers(r, other.regimentId)).toBe(false);
  expect(r).toEqual(poor);
  r.gold = 1000;
  r.phase = "battle";
  const battle = structuredClone(r);
  expect(addRegimentMembers(r, other.regimentId)).toBe(false);
  expect(r).toEqual(battle);
});
