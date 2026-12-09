import { describe, it, expect } from "vitest";
import {
  decisionFixture,
  buyPlan,
  playDecision,
  advanceDecision,
} from "./fixtures/decision-play";
import {
  isolatedDecisionStorage,
  DecisionCampaign,
} from "../src/expedition/trials/decision-campaign";
import {
  SaveRepository,
  migrateExpeditionSave,
  expeditionSaveKey,
} from "../src/expedition/platform/storage";
import { decisionRewardPolicy } from "../src/expedition/trials/decision-rewards";
import {
  addRegimentMembers,
  buyRegiment,
} from "../src/expedition/campaign/regiments";
import { decisionResult } from "../src/expedition/ui/decision-view";
import { BattleEngine } from "../src/expedition/battle/engine";
import { braceExtension } from "../src/expedition/battle/run-tactics";
import { skillOpportunity } from "../src/expedition/trials/skill-opportunity";

describe("Three V3.1 decision trials", () => {
  it("isolates all keys and preserves strict normal save validation", () => {
    const values = new Map([[expeditionSaveKey, "player-save"]]);
    const raw = {
      getItem: (k: string) => values.get(k) ?? null,
      setItem: (k: string, v: string) => {
        values.set(k, v);
      },
    };
    const isolated = isolatedDecisionStorage(raw, 310031),
      trial = new DecisionCampaign(isolated, 310031);
    const s = decisionFixture();
    new SaveRepository(isolated, trial.rewardPolicy).save(s.progress);
    expect(values.get(expeditionSaveKey)).toBe("player-save");
    expect(new SaveRepository(isolated, trial.rewardPolicy).load()).toEqual(
      s.progress,
    );
  });
  it.each(["warrior", "ranger", "mage"] as const)(
    "%s completes three actual regiment battles and reloadable rewards",
    (hero) => {
      const s = decisionFixture(hero);
      buyPlan(s, "front");
      for (let round = 0; round < 3; round++) {
        if (round === 1) buyPlan(s, "flank");
        if (round === 2) buyPlan(s, "pike");
        const { engine, report } = playDecision(s, "contact");
        expect(engine.result?.reason, JSON.stringify(report)).toBe("victory");
        expect(report.stories.length).toBeLessThanOrEqual(2);
        expect(
          migrateExpeditionSave(s.progress, false, decisionRewardPolicy),
        ).toEqual(s.progress);
        expect(new Set(engine.store.units.map((u) => u.id)).size).toBe(
          engine.store.units.length,
        );
        expect(
          engine.store.units.filter((u) => u.leader && u.team === 0),
        ).toHaveLength(s.progress.run!.regiments!.length);
        if (round < 2) advanceDecision(s);
      }
      const v = s.trial.view(s.progress)!;
      expect(v.complete).toBe(true);
      expect(v.reports).toHaveLength(3);
      expect(
        s.trial.recordFeedback(s.progress, {
          replay: "none",
          choice: "尚未有感",
          next: "下次比較右翼騎兵",
        }),
      ).toBe(true);
      const reloaded = new DecisionCampaign(s.storage, 310031, hero);
      expect(reloaded.view(s.progress)!.feedback?.replay).toBe("none");
      expect(
        decisionResult(reloaded.view(s.progress)!, s.progress.run!),
      ).toContain("data-decision-feedback");
    },
    30000,
  );
  it("retry restores exact pre-battle spending and rebuild restores the same preparation budget", () => {
    const s = decisionFixture(),
      checkpoint = structuredClone(s.progress);
    buyPlan(s, "flank");
    const draft = structuredClone(s.progress);
    playDecision(s);
    expect(s.trial.restore(false)).toEqual(draft);
    expect(s.trial.restore(true)).toEqual(checkpoint);
    expect(s.trial.restore(true)).toEqual(checkpoint);
  });
  it("offers only owned tactical abilities and a generic card independently of enemies", () => {
    const s = decisionFixture();
    const a = decisionRewardPolicy.createOffer(s.progress.run!);
    expect(a.candidates).toContain("shield-cover");
    expect(a.candidates).toContain("steady-pike");
    expect(a.candidates).not.toContain("rider-reform");
    buyPlan(s, "flank");
    expect(
      decisionRewardPolicy.createOffer(s.progress.run!).candidates,
    ).toContain("rider-reform");
    expect(
      a.candidates.some((id) =>
        ["reserves", "field-armor", "skill-drill"].includes(id),
      ),
    ).toBe(true);
    const config = s.trial.setup(s.progress.run!);
    s.progress.run!.runUpgrades["shield-cover"] = 1;
    expect(s.trial.setup(s.progress.run!).enemies).toEqual(config.enemies);
  });
  it("same gold buys ten existing members or ten new members plus one leader and consumes a grid slot", () => {
    const a = decisionFixture(),
      b = decisionFixture();
    const g = a.progress.run!.regiments![0];
    addRegimentMembers(a.progress.run!, g.regimentId);
    addRegimentMembers(a.progress.run!, g.regimentId);
    buyRegiment(b.progress.run!, "infantry");
    expect(a.progress.run!.gold).toBe(b.progress.run!.gold);
    expect(a.progress.run!.roster.length).toBe(b.progress.run!.roster.length);
    expect(a.progress.run!.regiments).toHaveLength(3);
    expect(b.progress.run!.regiments).toHaveLength(4);
  });
  it("early skill request and actual contact produce different real skill hits", () => {
    const a = decisionFixture(),
      b = decisionFixture();
    buyPlan(a, "front");
    buyPlan(b, "front");
    const early = playDecision(a, "early"),
      late = playDecision(b, "contact");
    expect(early.status).toBe("noTarget");
    expect(early.report.skillHits).toBe(0);
    expect(late.status, JSON.stringify(late.report)).toBe("cast");
    expect(late.report.skillHits).toBeGreaterThan(0);
  });
  it.each([
    ["front", "shield-cover", "protectedHits"],
    ["pike", "steady-pike", "bracedStops"],
    ["flank", "rider-reform", "reforms"],
  ] as const)(
    "%s reward %s triggers in the next real battle",
    (plan, card, counter) => {
      const s = decisionFixture();
      buyPlan(s, plan);
      playDecision(s);
      advanceDecision(s, card);
      expect(s.progress.run!.runUpgrades[card]).toBe(1);
      const { engine, report } = playDecision(s, "contact");
      expect(report.victory).toBe(true);
      expect(report[counter], JSON.stringify(report)).toBeGreaterThan(0);
      if (card === "steady-pike") {
        const pike = engine.store.units.find(
          (u) => u.team === 0 && u.kind === "spearman",
        )!;
        expect(braceExtension(pike, engine.combat.runEffects)).toBe(6);
      }
      if (plan === "flank") expect(report.cavalryHits).toBeGreaterThan(0);
    },
    15000,
  );
  it("front-line gaps actually fill and the alternative route changes real terrain and enemies", () => {
    const s = decisionFixture();
    buyPlan(s, "front");
    expect(playDecision(s, "contact").report.gapsFilled).toBeGreaterThan(0);
    advanceDecision(s, "shield-cover", "1:east");
    const setup = s.trial.setup(s.progress.run!);
    expect(setup.terrain).toBe("forest");
    expect(setup.enemies).toEqual([
      { kind: "infantry", count: 72 },
      { kind: "archer", count: 12 },
    ]);
    expect(playDecision(s, "contact").report.victory).toBe(true);
  }, 15000);
  it("rejects forged rewards and invalid deployment inputs, and preserves corrupted trial metadata", () => {
    const s = decisionFixture();
    buyPlan(s, "front");
    playDecision(s);
    const forged = structuredClone(s.progress);
    forged.run!.pendingOffer!.candidates[0] = "rider-reform";
    expect(() =>
      migrateExpeditionSave(forged, false, decisionRewardPolicy),
    ).toThrow();
    const setup = s.trial.setup(s.progress.run!);
    expect(
      () => new BattleEngine({ ...setup, enemyDeployment: { centerX: NaN } }),
    ).toThrow();
    const raw = "{broken";
    s.values.set("session", raw);
    const trial = new DecisionCampaign(s.storage, 310031);
    trial.create("warrior");
    expect(s.values.get("session")).toBe(raw);
    expect(trial.notice).toContain("暫存");
  });
  it("opportunity projection is read-only and respects hero control and cooldown", () => {
    const s = decisionFixture(),
      b = new BattleEngine(s.trial.setup(s.progress.run!));
    const before = structuredClone(b.store.units);
    expect(skillOpportunity(b).targets).toBe(0);
    expect(b.store.units).toEqual(before);
    b.hero.control = { untilTick: 200, immuneUntilTick: 220 };
    expect(skillOpportunity(b).label).toContain("受控");
    b.combat.skillReadyAt = 20;
    expect(skillOpportunity(b).label).toContain("冷卻");
  });
});
