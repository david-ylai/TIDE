import { describe, expect, it } from "vitest";
import {
  newProgress,
  newRun,
  settleBattle,
  nextStage,
  beginBattle,
  recruit,
  battleSetup,
} from "../src/expedition/campaign/progress";
import {
  createRewardOffer,
  canUseUpgradeNow,
  eligibleUpgrades,
  selectRunUpgrade,
} from "../src/expedition/campaign/rewards";
import {
  migrateExpeditionSave,
  SaveRepository,
} from "../src/expedition/platform/storage";
import { runUpgrades, rewardRules } from "../src/expedition/data/run-upgrades";
import { BattleEngine } from "../src/expedition/battle/engine";
import type { BattleResult } from "../src/expedition/model";

const win: BattleResult = {
  victory: true,
  reason: "victory",
  kills: 32,
  casualties: 0,
  deadRosterIds: [],
  seconds: 20,
};
const fixture = () => {
  const p = newProgress();
  p.run = newRun(p.profile, "warrior", "reward-fixture");
  return p as typeof p & { run: NonNullable<typeof p.run> };
};
const victory = () => {
  const p = fixture();
  beginBattle(p.run);
  settleBattle(p, win);
  return p;
};
describe("Step 6 reward transaction", () => {
  it("settles once, persists three choices, requires a free choice before the next deployment", () => {
    const p = victory(),
      run = p.run;
    const gold = run.gold,
      offer = structuredClone(run.pendingOffer!);
    expect(run.phase).toBe("result");
    expect(settleBattle(p, win)).toBe(false);
    expect(nextStage(run)).toBe(true);
    expect(beginBattle(run)).toBe(false);
    expect(recruit(run, "infantry", 1)).toBe(false);
    expect(nextStage(run)).toBe(false);
    expect(selectRunUpgrade(run, "stale", offer.candidates[0])).toBe(false);
    expect(selectRunUpgrade(run, offer.offerId, "not-offered")).toBe(false);
    expect(selectRunUpgrade(run, offer.offerId, offer.candidates[0])).toBe(
      true,
    );
    expect(selectRunUpgrade(run, offer.offerId, offer.candidates[0])).toBe(
      false,
    );
    expect(run.gold).toBe(gold);
    expect(run.stage).toBe(1);
    expect(run.phase).toBe("preparation");
    expect(run.rewardHistory).toEqual([
      { ...offer, selectedId: offer.candidates[0] },
    ]);
    expect(run.runUpgrades).toEqual({ [offer.candidates[0]]: 1 });
    expect(migrateExpeditionSave(p)).toEqual(p);
  });
  it.each(["result", "reward"] as const)(
    "reloads the same %s offer and never rerolls rare choices",
    (phase) => {
      const p = victory();
      if (phase === "reward") nextStage(p.run);
      let raw = JSON.stringify(p);
      const repository = new SaveRepository({
        getItem: () => raw,
        setItem: (_k, v) => {
          raw = v;
        },
      });
      const restored = repository.load();
      expect(restored).toEqual(p);
      expect(repository.save(restored)).toBe(true);
      expect(repository.load().run?.pendingOffer).toEqual(p.run.pendingOffer);
    },
  );
  it("old settled victory gets a stable offer without re-settling gold", () => {
    const p = victory();
    const old = JSON.parse(JSON.stringify(p));
    old.version = 2;
    delete old.run.runUpgrades;
    delete old.run.pendingOffer;
    delete old.run.rewardHistory;
    delete old.run.rewardStartStage;
    const a = migrateExpeditionSave(old),
      b = migrateExpeditionSave(old);
    expect(a.run!.gold).toBe(p.run.gold);
    expect(a.run!.pendingOffer).toEqual(b.run!.pendingOffer);
    expect(a.version).toBe(5);
    expect(nextStage(a.run!)).toBe(true);
    expect(
      selectRunUpgrade(
        a.run!,
        a.run!.pendingOffer!.offerId,
        a.run!.pendingOffer!.candidates[0],
      ),
    ).toBe(true);
    expect(migrateExpeditionSave(a)).toEqual(a);
  });
  it("migrates a mid-campaign v2 preparation without invented past abilities", () => {
    const p = fixture(),
      old = JSON.parse(JSON.stringify(p));
    old.version = 2;
    old.run.stage = 8;
    const restored = migrateExpeditionSave(old);
    expect(restored.run!.rewardStartStage).toBe(8);
    expect(restored.run!.runUpgrades).toEqual({});
    expect(restored.run!.gold).toBe(120);
  });
  it.each(["defeat", "final"])(
    "does not offer unusable rewards for %s",
    (kind) => {
      const p = fixture();
      if (kind === "final") {
        p.run.stage = 14;
        p.run.rewardStartStage = 14;
      }
      beginBattle(p.run);
      settleBattle(
        p,
        kind === "final" ? win : { ...win, victory: false, reason: "wipe" },
      );
      expect(p.run.pendingOffer).toBeNull();
      expect(nextStage(p.run)).toBe(false);
      expect(p.run.banked).toBe(true);
      expect(migrateExpeditionSave(p)).toEqual(p);
    },
  );
  it("fresh expeditions clear stacks and offer history", () => {
    const p = victory();
    nextStage(p.run);
    selectRunUpgrade(
      p.run,
      p.run.pendingOffer!.offerId,
      p.run.pendingOffer!.candidates[0],
    );
    const fresh = newRun(p.profile, "mage", "new");
    expect(fresh.runUpgrades).toEqual({});
    expect(fresh.rewardHistory).toEqual([]);
    expect(fresh.pendingOffer).toBeNull();
  });
  it.each(["seed", "candidate", "selection", "stacks", "settlement"])(
    "rejects corrupted %s evidence rather than applying it",
    (kind) => {
      const p = victory();
      if (kind === "seed") p.run.pendingOffer!.seed++;
      if (kind === "candidate")
        p.run.pendingOffer!.candidates[0] = "not-an-upgrade";
      if (kind === "selection")
        p.run.pendingOffer!.selectedId = p.run.pendingOffer!.candidates[0];
      if (kind === "stacks") p.run.runUpgrades.reserves = 99;
      if (kind === "settlement") p.run.pendingOffer!.settlementId = "forged";
      expect(() => migrateExpeditionSave(p)).toThrow();
    },
  );
});
describe("Step 6 seeded eligibility and pure configuration", () => {
  it("has twelve distinct tactical abilities and fully serializable trigger/limit data", () => {
    expect(runUpgrades.length).toBeGreaterThanOrEqual(12);
    expect(JSON.parse(JSON.stringify(runUpgrades))).toEqual(runUpgrades);
    for (const d of runUpgrades)
      for (const key of [
        "trigger",
        "target",
        "duration",
        "cooldown",
        "stacking",
        "cap",
      ] as const)
        expect(d[key].length).toBeGreaterThan(0);
  });
  it("fixed seeds give unique, useful, profession-appropriate offers even with no matching troops", () => {
    const run = fixture().run;
    run.roster = [{ id: 0, kind: "cavalry", wounded: false }];
    for (let i = 0; i < 100; i++) {
      run.id = `seed-${i}`;
      const a = createRewardOffer(run),
        b = createRewardOffer(structuredClone(run));
      expect(a).toEqual(b);
      expect(new Set(a.candidates).size).toBe(3);
      const defs = a.candidates.map((id) =>
        runUpgrades.find((d) => d.id === id)!,
      );
      expect(defs.some((d) => canUseUpgradeNow(d, run))).toBe(true);
      expect(
        defs.some((d) => d.tags.includes("mage") || d.tags.includes("ranger")),
      ).toBe(false);
    }
  });
  it("filters caps, prerequisites and symmetric exclusions", () => {
    const run = fixture().run;
    const base = runUpgrades[0];
    const catalog = [
      { ...base, id: "a", maxStacks: 1, exclusions: ["b"] },
      { ...base, id: "b" },
      { ...base, id: "c", prerequisites: ["b"] },
    ];
    run.runUpgrades = { a: 1 };
    expect(eligibleUpgrades(run, catalog)).toEqual([]);
    run.runUpgrades = { b: 1 };
    expect(eligibleUpgrades(run, catalog).map((d) => d.id)).toEqual(["b", "c"]);
  });
  it("fills insufficient candidates from effective generic abilities, without reroll loops", () => {
    const run = fixture().run;
    const offer = createRewardOffer(run, []);
    expect(offer.candidates).toEqual(rewardRules.genericIds);
    for (const d of runUpgrades.filter(
      (d) => !rewardRules.genericIds.includes(d.id as never),
    ))
      run.runUpgrades[d.id] = d.maxStacks;
    expect(createRewardOffer(run).candidates.slice().sort()).toEqual(
      [...rewardRules.genericIds].sort(),
    );
  });
  it("never compounds deployment stats on repeated previews or battles", () => {
    const run = fixture().run;
    run.bonuses.health = 0.04;
    run.runUpgrades = { reserves: 2, "field-armor": 1 };
    const a = new BattleEngine(battleSetup(run)),
      b = new BattleEngine(battleSetup(run));
    expect(a.store.units[0].stats.hp).toBeCloseTo(54 * 1.04 * 1.06);
    expect(a.store.units[0].stats.armor).toBeCloseTo(0.33);
    expect(a.store.units.map((u) => u.stats)).toEqual(
      b.store.units.map((u) => u.stats),
    );
    expect(a.store.units.find((u) => u.team === 1)!.stats.hp).toBe(
      54 * a.setup.enemyScale,
    );
  });
});
