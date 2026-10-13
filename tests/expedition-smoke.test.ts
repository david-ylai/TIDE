import { describe, expect, it } from "vitest";
import { BattleEngine } from "../src/expedition/battle/engine";
import { stages } from "../src/expedition/data/campaign";
import {
  battleSetup,
  newProgress,
  newRun,
  recruit,
  settleBattle,
  nextStage,
} from "../src/expedition/campaign/progress";
import type { UnitKind } from "../src/expedition/model";
import { selectRunUpgrade } from "../src/expedition/campaign/rewards";

describe("V3 playable expedition", () => {
  it.each(["warrior", "ranger", "mage"] as const)(
    "runs all 15 baseline stages without reward effects, with earned gold and half-health casualties: %s",
    async (hero) => {
      const p = newProgress();
      p.run = newRun(p.profile, hero, "smoke");
      // A local melee skill needs more ranged support than a remote area skill.
      // Both rotations use the actual recruitment API and only earned gold.
      const purchases: UnitKind[] =
        hero === "warrior"
          ? [
              "infantry",
              "infantry",
              "spearman",
              "archer",
              "archer",
              "infantry",
              "spearman",
              "archer",
              "archer",
              "cavalry",
            ]
          : ["infantry", "infantry", "spearman", "archer", "archer", "cavalry"];
      const rows = [];
      let purchase = 0;
      for (const stage of stages) {
        while (recruit(p.run, purchases[purchase % purchases.length], 1))
          purchase++;
        const battle = new BattleEngine({
          ...battleSetup(p.run),
          runUpgrades: {},
        });
        p.run.phase = "battle";
        for (let tick = 0; tick < 3601 && !battle.result; tick++) {
          battle.step();
          if (tick % 20 === 0) battle.useSkill();
        }
        rows.push({
          stage: stage.id,
          army: p.run.roster.length,
          seconds: Math.round(battle.time),
          result: battle.result?.reason,
          remaining: battle.store.alive[0],
        });
        if (battle.result?.reason === "timeout")
          console.info(
            "stalled battle",
            JSON.stringify({
              stage: stage.id,
              anchors: battle.formation.anchors,
              frontline: battle.squads
                .filter((s) =>
                  s.members.some((id) => battle.store.require(id).hp > 0),
                )
                .map((s) => ({
                  id: s.id,
                  team: s.team,
                  x: s.x,
                  y: s.y,
                  home: s.home,
                })),
              sides: battle.store.alive,
              units: battle.store.units
                .filter((u) => u.hp > 0 && !u.hero)
                .filter((_, i) => i % 8 === 0)
                .map((u) => ({
                  id: u.id,
                  team: u.team,
                  kind: u.kind,
                  x: Math.round(u.x),
                  y: Math.round(u.y),
                  target: u.target,
                  slot: [
                    Math.round((battle.squads[u.squad]?.x ?? 0) + u.slotX),
                    Math.round((battle.squads[u.squad]?.y ?? 0) + u.slotY),
                  ],
                  nearest: battle.index.nearest(u, 2000)?.id,
                })),
            }),
          );
        expect(battle.result, `stage ${stage.id}`).not.toBeNull();
        expect(battle.result?.reason, JSON.stringify(rows)).toBe("victory");
        settleBattle(p, battle.result!);
        if (nextStage(p.run)) {
          const offer = p.run.pendingOffer!;
          selectRunUpgrade(p.run, offer.offerId, offer.candidates[0]);
        }
        // Allow the worker to report progress between CPU-heavy campaign stages.
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
      }
      console.info(`V3 campaign audit ${hero}`, JSON.stringify(rows));
      expect(p.run.roster.length).toBeGreaterThanOrEqual(1000);
      expect(p.profile.completedRuns).toBe(1);
    },
    // This budget covers an entire 15-stage CPU audit, not a game's per-battle limit.
    180000,
  );
  it("keeps fixed-step simulation deterministic", () => {
    const p = newProgress(),
      run = newRun(p.profile, "ranger", "determinism");
    const a = new BattleEngine(battleSetup(run)),
      b = new BattleEngine(battleSetup(run));
    for (let i = 0; i < 200; i++) {
      a.step();
      b.step();
    }
    expect(a.store.units.map((u) => [u.x, u.y, u.hp])).toEqual(
      b.store.units.map((u) => [u.x, u.y, u.hp]),
    );
  });
});
