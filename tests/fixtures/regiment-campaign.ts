import { expect } from "vitest";
import {
  newProgress,
  newRegimentRun,
  battleSetup,
  beginBattle,
  settleBattle,
  nextStage,
} from "../../src/expedition/campaign/progress";
import {
  buyRegiment,
  addRegimentMembers,
  moveRegiment,
  unlockedSlots,
} from "../../src/expedition/campaign/regiments";
import {
  availableNodes,
  enterRoute,
} from "../../src/expedition/campaign/routes";
import { selectRunUpgrade } from "../../src/expedition/campaign/rewards";
import { migrateExpeditionSave } from "../../src/expedition/platform/storage";
import { BattleEngine } from "../../src/expedition/battle/engine";
import { unitKinds, type HeroKind } from "../../src/expedition/model";
import { locateSquads } from "../../src/expedition/battle/squad-tactics";
import { planHighlandRoutes } from "../../src/expedition/battle/highland-tactics";

export async function verifyRegimentCampaign(hero: HeroKind): Promise<void> {
  const p = newProgress();
  p.run = newRegimentRun(p.profile, hero, `v31-${hero}`);
  const r = p.run,
    rows = [];
  const target =
    hero === "warrior"
      ? { infantry: 0.3, spearman: 0.2, archer: 0.45, cavalry: 0.05 }
      : { infantry: 0.4, spearman: 0.2, archer: 0.35, cavalry: 0.05 };
  for (let stage = 0; stage < 15; stage++) {
    for (let step = 0; step < 3000; step++) {
      const kinds = [...unitKinds].sort(
        (a, b) =>
          r.roster.filter((s) => s.kind === a).length / r.roster.length -
          target[a] -
          (r.roster.filter((s) => s.kind === b).length / r.roster.length -
            target[b]),
      );
      let changed = false;
      for (const kind of kinds) {
        if (kind === "cavalry" && stage < 4) continue;
        const g = r.regiments!.find(
          (g) => g.kind === kind && g.memberSoldierIds.length < 50,
        );
        if (g ? addRegimentMembers(r, g.regimentId) : buyRegiment(r, kind)) {
          changed = true;
          break;
        }
      }
      if (!changed) break;
    }
    expect(r.gold).toBeGreaterThanOrEqual(0);
    // The player-facing board matters: keep new archers behind the melee line,
    // instead of accepting the shop's first empty cell even when it is exposed.
    const free = new Set(unlockedSlots(r));
    for (const kind of ["infantry", "spearman", "archer", "cavalry"] as const) {
      for (const g of r.regiments!.filter((g) => g.kind === kind)) {
        const score = (slot: number) =>
          Math.abs(Math.floor(slot / 10) - (kind === "archer" ? 1 : 0)) * 100 +
          (kind === "cavalry" ? -1 : 1) * Math.abs((slot % 10) - 4.5);
        const slot = [...free].sort((a, b) => score(a) - score(b) || a - b)[0];
        moveRegiment(r, g.regimentId, slot);
        free.delete(slot);
      }
    }
    const preparedProgress = structuredClone(p);
    const b = new BattleEngine(battleSetup(r));
    const ordinary = b.store.units.filter((u) => !u.hero && !u.leader);
    const deployed = r.roster.length;
    expect(ordinary.filter((u) => u.team === 0)).toHaveLength(deployed);
    expect(ordinary.filter((u) => u.team === 1)).toHaveLength(
      b.setup.enemies.reduce((n, g) => n + g.count, 0),
    );
    expect(b.store.units.filter((u) => u.team === 0 && u.leader)).toHaveLength(
      r.regiments!.length,
    );
    expect(b.store.units.filter((u) => u.hero)).toHaveLength(1);
    expect(new Set(b.store.units.map((u) => u.id)).size).toBe(
      b.store.units.length,
    );
    beginBattle(r);
    for (let tick = 0; tick < 3601 && !b.result; tick++) {
      b.step();
      if (tick % 20 === 0) b.useSkill();
    }
    rows.push({
      stage: stage + 1,
      army: r.roster.length,
      enemies: b.setup.enemies.reduce((n, g) => n + g.count, 0),
      seconds: Math.round(b.time),
      result: b.result?.reason,
      remaining: b.store.alive[0],
      enemyRemaining: b.store.alive[1],
      terrain: b.setup.terrain,
      leaders: r.regiments!.length,
    });
    console.info(`V3.1 ${hero}`, JSON.stringify(rows.at(-1)));
    if (b.result?.reason === "timeout")
      console.info(
        "stalled-regiments",
        JSON.stringify({
          routes: [
            ...planHighlandRoutes(locateSquads(b.squads, b.store), b.terrain),
          ]
            .map(([id, r]) => ({
              id,
              target: r.target,
              points: r.points.map((p) => ({ x: p.x, y: p.y })),
              position: {
                x: b.store.get(r.target)?.x,
                y: b.store.get(r.target)?.y,
              },
            }))
            .slice(0, 16),
          anchors: b.formation.anchors,
          alive: b.store.alive,
          enemies: b.store.units
            .filter((u) => u.team === 1 && u.hp > 0)
            .slice(0, 12)
            .map((u) => ({
              id: u.id,
              kind: u.kind,
              x: u.x,
              y: u.y,
              target: u.target,
              near: b.index.nearest(u, 5000)?.id,
            })),
          units: b.store.units
            .filter((u) => u.hp > 0)
            .slice(0, 12)
            .map((u) => ({
              id: u.id,
              kind: u.kind,
              team: u.team,
              x: u.x,
              y: u.y,
              target: u.target,
              home: b.squads[u.squad]?.home,
              slot: [u.slotX, u.slotY],
            })),
        }),
      );
    expect(b.result?.reason, JSON.stringify({ rows, preparedProgress })).toBe(
      "victory",
    );
    settleBattle(p, b.result!);
    expect(r.roster.length).toBe(
      deployed -
        b.result!.casualties +
        (r.result!.recoveredRosterIds?.length ?? 0),
    );
    if (nextStage(r)) {
      const offer = r.pendingOffer!;
      selectRunUpgrade(r, offer.offerId, offer.candidates[stage % 3]);
      const choices = availableNodes(r),
        selected =
          choices.find((n) => n.terrainId === "plains") ??
          choices.find((n) => n.terrainId === "highland") ??
          choices[0];
      enterRoute(r, selected.nodeId);
    }
    expect(migrateExpeditionSave(p).run).toEqual(r);
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }
  expect(p.profile.completedRuns).toBe(1);
  expect(r.rewardHistory).toHaveLength(14);
}
