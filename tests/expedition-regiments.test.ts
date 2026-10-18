import { describe, expect, it } from "vitest";
import {
  newProgress,
  newRegimentRun,
  beginBattle,
} from "../src/expedition/campaign/progress";
import {
  buyRegiment,
  reinforceRegiment,
  expandRegiment,
  sellRegiment,
  moveRegiment,
  unlockedSlots,
} from "../src/expedition/campaign/regiments";
import { migrateExpeditionSave } from "../src/expedition/platform/storage";
const fresh = () =>
  newRegimentRun(newProgress().profile, "warrior", "regiment-test");
describe("V3.1 regiment domain", () => {
  it("preserves 40 individual IDs in three permanent regiments", () => {
    const r = fresh();
    expect(r.regiments!.map((g) => g.memberSoldierIds.length)).toEqual([
      24, 8, 8,
    ]);
    expect(new Set(r.roster.map((s) => s.id)).size).toBe(40);
    expect(unlockedSlots(r)).toHaveLength(6);
    r.stage = 14;
    expect(unlockedSlots(r)).toHaveLength(50);
  });
  it("expands one regiment with five real soldiers without buying a level", () => {
    const r = fresh();
    r.gold = 500;
    const g = r.regiments![1];
    expect(expandRegiment(r, g.regimentId)).toBe(true);
    expect(g.level).toBe(1);
    expect(g.capacity).toBe(15);
    expect(g.memberSoldierIds).toHaveLength(13);
    expect(expandRegiment(r, g.regimentId)).toBe(true);
    expect(g.level).toBe(1);
    expect(g.capacity).toBe(20);
    expect(g.memberSoldierIds).toHaveLength(18);
    expect(r.gold).toBe(400);
    expect(r.regiments![0].level).toBe(1);
    expect(new Set(r.roster.map((s) => s.id)).size).toBe(50);
  });
  it("caps reinforcement and upgrade additions at fifty and preserves wounds", () => {
    const r = fresh();
    r.gold = 10000;
    const g = r.regiments![0];
    r.roster[0].wounded = true;
    while (g.capacity < 50) expandRegiment(r, g.regimentId);
    reinforceRegiment(r, g.regimentId, 50);
    expect(g.memberSoldierIds).toHaveLength(50);
    expandRegiment(r, g.regimentId);
    expect(g.memberSoldierIds).toHaveLength(50);
    expect(g.level).toBe(1);
    expect(reinforceRegiment(r, g.regimentId, 1)).toBe(false);
    expect(r.roster[0].wounded).toBe(true);
  });
  it("moves, swaps, locks slots and preserves exact positions on reload", () => {
    const r = fresh(),
      [a, b] = r.regiments!;
    const old = a.slotIndex;
    expect(moveRegiment(r, a.regimentId, b.slotIndex)).toBe(true);
    expect(b.slotIndex).toBe(old);
    expect(moveRegiment(r, a.regimentId, 49)).toBe(false);
    expect(moveRegiment(r, a.regimentId, 15)).toBe(true);
    const p = newProgress();
    p.run = r;
    expect(migrateExpeditionSave(p).run).toEqual(r);
  });
  it("prevents duplicate refunds, money creation, empty-army battle and combat trading", () => {
    const r = fresh();
    r.gold = 1000;
    buyRegiment(r, "cavalry");
    const g = r.regiments!.at(-1)!;
    const paid = g.investedGold;
    expect(g.memberSoldierIds).toHaveLength(10);
    sellRegiment(r, g.regimentId);
    expect(r.gold).toBe(1000 - paid + Math.floor(paid / 2));
    expect(sellRegiment(r, g.regimentId)).toBe(false);
    for (const group of [...r.regiments!]) sellRegiment(r, group.regimentId);
    expect(beginBattle(r)).toBe(false);
    expect(r.roster).toHaveLength(0);
    const p = newProgress();
    p.run = r;
    expect(migrateExpeditionSave(p).run!.roster).toHaveLength(0);
    buyRegiment(r, "infantry");
    beginBattle(r);
    expect(buyRegiment(r, "infantry")).toBe(false);
  });
  it("blocks purchases when full, insufficient money, and validates membership corruption", () => {
    const r = fresh();
    r.gold = 0;
    expect(buyRegiment(r, "archer")).toBe(false);
    expect(expandRegiment(r, r.regiments![0].regimentId)).toBe(false);
    r.gold = 10000;
    for (let i = 0; i < 3; i++) expect(buyRegiment(r, "infantry")).toBe(true);
    expect(buyRegiment(r, "infantry")).toBe(false);
    const p = newProgress();
    p.run = r;
    r.regiments![0].memberSoldierIds.push(r.regiments![1].memberSoldierIds[0]);
    expect(() => migrateExpeditionSave(p)).toThrow();
  });
});
