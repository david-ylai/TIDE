import { describe, expect, it } from "vitest";
import {
  newProgress,
  newRun,
  newRegimentRun,
  settleBattle,
  nextStage,
  beginBattle,
  battleSetup,
} from "../src/expedition/campaign/progress";
import {
  availableNodes,
  enterRoute,
  campaignMap,
  routeStage,
  estimatedPower,
} from "../src/expedition/campaign/routes";
import {
  selectRunUpgrade,
  createRewardOffer,
} from "../src/expedition/campaign/rewards";
import {
  migrateExpeditionSave,
  SaveRepository,
} from "../src/expedition/platform/storage";
import { stages } from "../src/expedition/data/campaign";
import { BattleEngine } from "../src/expedition/battle/engine";
const win = {
  victory: true,
  reason: "victory" as const,
  kills: 30,
  casualties: 0,
  deadRosterIds: [],
  seconds: 15,
};
describe("V3.1 route and save transactions", () => {
  it("advances all 15 layers, merges at bosses, never skips or repeats rewards", () => {
    const p = newProgress();
    p.run = newRegimentRun(p.profile, "warrior", "route-test");
    const r = p.run;
    for (let stage = 0; stage < 15; stage++) {
      expect(r.stage).toBe(stage);
      expect(beginBattle(r)).toBe(true);
      expect(settleBattle(p, win)).toBe(true);
      expect(settleBattle(p, win)).toBe(false);
      expect(migrateExpeditionSave(p).run).toEqual(r);
      if (stage === 14) {
        expect(r.banked).toBe(true);
        expect(nextStage(r)).toBe(false);
        expect(r.pendingOffer).toBeNull();
        break;
      }
      nextStage(r);
      const offer = r.pendingOffer!;
      expect(offer.candidates).toEqual([
        "basic-health",
        "basic-damage",
        "basic-armor",
      ]);
      const gold = r.gold;
      expect(
        selectRunUpgrade(r, offer.offerId, offer.candidates[stage % 3]),
      ).toBe(true);
      expect(r.phase).toBe("map");
      expect(beginBattle(r)).toBe(false);
      expect(selectRunUpgrade(r, offer.offerId, offer.candidates[0])).toBe(
        false,
      );
      const choices = availableNodes(r);
      expect(choices).toHaveLength((stage + 2) % 5 === 0 ? 1 : 3);
      expect(enterRoute(r, `${stage + 2}:center`)).toBe(false);
      expect(enterRoute(r, "0:center")).toBe(false);
      expect(migrateExpeditionSave(p).run).toEqual(r);
      const selected = choices[stage % choices.length];
      expect(enterRoute(r, selected.nodeId)).toBe(true);
      expect(r.phase).toBe("preparation");
      expect(r.gold).toBe(gold);
      expect(enterRoute(r, selected.nodeId)).toBe(false);
      expect(migrateExpeditionSave(p).run).toEqual(r);
    }
    expect(r.rewardHistory).toHaveLength(14);
    expect(r.route!.visitedNodeIds).toHaveLength(15);
    expect(p.profile.completedRuns).toBe(1);
  });
  it("retains original stage data and keeps same-layer power close", () => {
    const r = newRegimentRun(newProgress().profile, "mage", "variant-test"),
      before = JSON.stringify(stages);
    const nodes = campaignMap(r.route!.mapSeed).nodes.filter(
      (n) => n.stageIndex === 7,
    );
    const powers = nodes.map((n) => estimatedPower(routeStage(r, n.nodeId)));
    expect(Math.max(...powers) / Math.min(...powers)).toBeLessThan(1.1);
    expect(JSON.stringify(stages)).toBe(before);
  });
  it("migrates legacy rewards and IDs without losing wounds or gold", () => {
    const p = newProgress();
    p.run = newRun(p.profile, "ranger", "old-save");
    p.run.roster[0].wounded = true;
    beginBattle(p.run);
    settleBattle(p, win);
    nextStage(p.run);
    const offer = structuredClone(p.run.pendingOffer!);
    selectRunUpgrade(p.run, offer.offerId, offer.candidates[0]);
    p.run.roster[0].wounded = true;
    const old = { ...p, version: 3 },
      restored = migrateExpeditionSave(old);
    expect(restored.version).toBe(7);
    expect(restored.run!.gold).toBe(p.run.gold);
    expect(restored.run!.roster.map((s) => [s.id, s.kind, s.wounded])).toEqual(
      p.run.roster.map((s) => [s.id, s.kind, s.wounded]),
    );
    expect(restored.run!.rewardHistory).toEqual(p.run.rewardHistory);
    expect(restored.run!.runUpgrades).toEqual(p.run.runUpgrades);
    expect(restored.run!.rewardVersion).toBe("legacy");
    expect(createRewardOffer(restored.run!).candidates).toEqual(
      createRewardOffer(p.run).candidates,
    );
    expect(migrateExpeditionSave(restored)).toEqual(restored);
  });
  it("rejects route tampering and never overwrites future saves", () => {
    const p = newProgress();
    p.run = newRegimentRun(p.profile, "warrior", "bad-route");
    p.run.route!.currentMapNodeId = "5:center";
    expect(() => migrateExpeditionSave(p)).toThrow();
    let raw = JSON.stringify({ ...p, version: 999 });
    const repo = new SaveRepository({
      getItem: () => raw,
      setItem: (_, v) => {
        raw = v;
      },
    });
    const blank = repo.load();
    expect(repo.save(blank)).toBe(false);
    expect(JSON.parse(raw).version).toBe(999);
  });
  it("applies basic upgrades to real soldiers and scales ordinary enemies separately", () => {
    const p = newProgress();
    p.run = newRegimentRun(p.profile, "warrior", "stats");
    const before = new BattleEngine(battleSetup(p.run));
    beginBattle(p.run);
    settleBattle(p, win);
    nextStage(p.run);
    selectRunUpgrade(p.run, p.run.pendingOffer!.offerId, "basic-health");
    enterRoute(p.run, availableNodes(p.run)[0].nodeId);
    const after = new BattleEngine(battleSetup(p.run));
    expect(
      after.store.units[0].stats.hp / before.store.units[0].stats.hp,
    ).toBeCloseTo(1.05);
    const enemy = before.store.units.find(
      (s) => s.team === 1 && !s.leader && s.kind === "infantry",
    )!;
    const ordinary = before.store.units.find(
      (u) => u.team === 0 && !u.hero && !u.leader && u.kind === "infantry",
    )!;
    expect(enemy.stats.hp / ordinary.stats.hp).toBeCloseTo(0.75 * 0.3);
    expect(
      before.store.units.filter((u) => u.team === 1 && !u.leader),
    ).toHaveLength(180);
    expect(before.store.alive[1]).toBeGreaterThan(180);
    expect(before.store.alive[0]).toBe(43);
  });
});
