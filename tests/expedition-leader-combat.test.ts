import { expect, it } from "vitest";
import {
  newProgress,
  newRegimentRun,
  battleSetup,
  beginBattle,
  settleBattle,
  nextStage,
} from "../src/expedition/campaign/progress";
import {
  buyRegiment,
  sellRegiment,
  addRegimentMembers,
} from "../src/expedition/campaign/regiments";
import { BattleEngine } from "../src/expedition/battle/engine";
import { selectRunUpgrade } from "../src/expedition/campaign/rewards";
import { availableNodes, enterRoute } from "../src/expedition/campaign/routes";
import { migrateExpeditionSave } from "../src/expedition/platform/storage";

it.each([false, true])(
  "small actual combat: leader initially dead=%s, formation moves, fills and deals damage",
  (leaderDies) => {
    const p = newProgress();
    p.run = newRegimentRun(p.profile, "warrior", "cohesion-small");
    const r = p.run;
    r.gold = 10000;
    buyRegiment(r, "infantry");
    const g = r.regiments!.at(-1)!;
    for (const other of [...r.regiments!])
      if (other !== g) sellRegiment(r, other.regimentId);
    addRegimentMembers(r, g.regimentId);
    addRegimentMembers(r, g.regimentId);
    let soldierDamage = 0,
      hits = 0;
    const b = new BattleEngine(
      {
        ...battleSetup(r),
        terrain: "plains",
        highlandId: undefined,
        enemies: [{ kind: "infantry", count: 8 }],
      },
      (e) => {
        if (e.source.team === 0 && !e.source.hero && e.damage > 0) {
          soldierDamage += e.damage;
          hits++;
        }
      },
    );
    const friends = b.store.units.filter((u) => u.team === 0 && !u.hero);
    const initialY = friends.reduce((n, u) => n + u.y, 0) / friends.length;
    const leader = friends.find((u) => u.leader)!;
    const leaderSlot = leader.slotIndex;
    const ordinary = friends.find((u) => !u.leader)!;
    if (leaderDies) {
      b.store.hurt(leader, 1e6, 0);
      b.store.hurt(ordinary, 1e6, 0);
    }
    let minY = initialY,
      maxSpread = 0;
    for (let i = 0; i < 900 && !b.result; i++) {
      b.step();
      const alive = friends.filter((u) => u.hp > 0);
      if (alive.length) {
        const center = {
          x: alive.reduce((n, u) => n + u.x, 0) / alive.length,
          y: alive.reduce((n, u) => n + u.y, 0) / alive.length,
        };
        minY = Math.min(minY, center.y);
        maxSpread = Math.max(
          maxSpread,
          ...alive.map((u) => Math.hypot(u.x - center.x, u.y - center.y)),
        );
      }
      if (leaderDies) expect(leader.hp).toBe(0);
    }
    expect(minY).toBeLessThan(initialY - 80);
    expect(hits).toBeGreaterThan(0);
    expect(soldierDamage).toBeGreaterThan(0);
    expect(maxSpread).toBeLessThan(160);
    expect(b.regimentalFormation.commands.has(g.regimentId)).toBe(true);
    expect(b.result?.reason).toBe("victory");
    if (leaderDies)
      expect(
        friends.some(
          (u) =>
            u.hp > 0 && u.squad === leader.squad && u.slotIndex === leaderSlot,
        ),
      ).toBe(true);
    const count = g.memberSoldierIds.length;
    beginBattle(r);
    expect(settleBattle(p, b.result!)).toBe(true);
    expect(r.roster).toHaveLength(
      count -
        b.result!.deadRosterIds.length +
        Math.round(b.result!.deadRosterIds.length * 0.85),
    );
    expect(nextStage(r)).toBe(true);
    const offer = r.pendingOffer!;
    selectRunUpgrade(r, offer.offerId, offer.candidates[0]);
    enterRoute(r, availableNodes(r)[0].nodeId);
    expect(migrateExpeditionSave(p).run).toEqual(r);
    const next = new BattleEngine(battleSetup(r));
    const restored = next.store.units.find((u) => u.leader)!;
    expect(restored.rosterId).toBe(g.leaderId);
    expect(restored.hp).toBe(restored.stats.hp);
    expect(
      next.store.units.filter((u) => u.team === 0 && !u.hero),
    ).toHaveLength(r.roster.length + 1);
    if (leaderDies)
      expect(
        next.store.units.some((u) => u.rosterId === ordinary.rosterId),
      ).toBe(true);
    console.info(
      JSON.stringify({
        scenario: leaderDies ? "leader-dead" : "normal",
        hits,
        soldierDamage,
        advance: initialY - minY,
        maxSpread,
        casualties: b.result!.casualties,
        leaderId: restored.rosterId,
      }),
    );
  },
);
