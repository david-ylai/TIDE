import { describe, expect, it } from "vitest";
import {
  battleSetup,
  newProgress,
  newRun,
  nextStage,
  recruit,
  settleBattle,
  upgradeMeta,
} from "../src/expedition/campaign/progress";
import { BattleEngine } from "../src/expedition/battle/engine";
import {
  migrateExpeditionSave,
  SaveRepository,
  expeditionSaveKey,
} from "../src/expedition/platform/storage";
import type { BattleResult } from "../src/expedition/model";
import { selectRunUpgrade } from "../src/expedition/campaign/rewards";
import type { RunState } from "../src/expedition/model";

function advance(run: RunState): void {
  expect(nextStage(run)).toBe(true);
  expect(run.phase).toBe("reward");
  const offer = run.pendingOffer!;
  expect(selectRunUpgrade(run, offer.offerId, offer.candidates[0])).toBe(true);
}

const win: BattleResult = {
  victory: true,
  reason: "victory",
  deadRosterIds: [0],
  kills: 32,
  casualties: 1,
  seconds: 22,
};
describe("V3 expedition lifecycle", () => {
  it("recruitment purchases permanent roster entries and is prep-only", () => {
    const p = newProgress();
    const run = newRun(p.profile, "mage", "test");
    expect(recruit(run, "cavalry", 5)).toBe(true);
    expect(run.roster.length).toBe(45);
    expect(run.gold).toBe(30);
    expect(recruit(run, "cavalry", 5)).toBe(false);
    expect(recruit(run, "infantry", -1)).toBe(false);
    run.phase = "battle";
    expect(recruit(run, "infantry", 1)).toBe(false);
  });
  it("victory returns casualties at half max HP, survivors at full and never compounds to quarter HP", () => {
    const p = newProgress();
    p.run = newRun(p.profile, "warrior", "test");
    p.run.phase = "battle";
    expect(settleBattle(p, win)).toBe(true);
    expect(settleBattle(p, win)).toBe(false);
    expect(p.run.roster.length).toBe(40);
    advance(p.run);
    let battle = new BattleEngine(battleSetup(p.run));
    expect(battle.store.units[0].hp).toBe(battle.store.units[0].stats.hp * 0.5);
    p.run.phase = "battle";
    settleBattle(p, win);
    advance(p.run);
    battle = new BattleEngine(battleSetup(p.run));
    expect(battle.store.units[0].hp).toBe(battle.store.units[0].stats.hp * 0.5);
    p.run.phase = "battle";
    settleBattle(p, { ...win, deadRosterIds: [], casualties: 0 });
    advance(p.run);
    battle = new BattleEngine(battleSetup(p.run));
    expect(battle.store.units[0].hp).toBe(battle.store.units[0].stats.hp);
  });
  it("wipe banks permanent points exactly once and cannot advance or farm defeat gold", () => {
    const p = newProgress();
    p.run = newRun(p.profile, "ranger", "test");
    p.run.phase = "battle";
    const gold = p.run.gold;
    settleBattle(p, { ...win, victory: false, reason: "wipe" });
    expect(p.run.gold).toBe(gold);
    expect(nextStage(p.run)).toBe(false);
    expect(p.profile.completedRuns).toBe(1);
    const points = p.profile.points;
    settleBattle(p, win);
    expect(p.profile.points).toBe(points);
  });
  it("meta upgrades have caps, use points and snapshot bonuses at new-run time", () => {
    const p = newProgress();
    p.profile.points = 100;
    expect(upgradeMeta(p, "vitality")).toBe(true);
    expect(p.profile.points).toBe(96);
    p.run = newRun(p.profile, "warrior", "test");
    expect(p.run.bonuses.health).toBe(0.04);
    expect(upgradeMeta(p, "vitality")).toBe(false);
  });
  it("cannot farm points by retiring an untouched opening army", () => {
    const p = newProgress();
    p.run = newRun(p.profile, "warrior", "test");
    p.run.phase = "battle";
    settleBattle(p, {
      victory: false,
      reason: "wipe",
      kills: 0,
      casualties: 0,
      deadRosterIds: [],
      seconds: 0,
    });
    expect(p.profile.points).toBe(0);
  });
  it("round-trips prep and result; interrupted battles restart without rewards", () => {
    const p = newProgress();
    p.run = newRun(p.profile, "warrior", "test");
    p.run.phase = "battle";
    const restored = migrateExpeditionSave(JSON.parse(JSON.stringify(p)));
    expect(restored.run?.phase).toBe("preparation");
    expect(restored.run?.gold).toBe(120);
    settleBattle(p, win);
    expect(migrateExpeditionSave(p)).toEqual(p);
  });
  it("does not overwrite corrupted, unknown-version or legacy saves", () => {
    const writes: string[] = [];
    const storage = {
      getItem: () => '{"version":999}',
      setItem: (key: string) => {
        writes.push(key);
      },
    };
    const repository = new SaveRepository(storage);
    repository.load();
    expect(repository.save(newProgress())).toBe(false);
    expect(writes).toEqual([]);
    const clean = new SaveRepository({
      getItem: () => null,
      setItem: (key) => {
        writes.push(key);
      },
    });
    clean.save(newProgress());
    expect(writes).toEqual([expeditionSaveKey]);
  });
});
