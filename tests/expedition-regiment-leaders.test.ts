import { describe, expect, it, vi } from "vitest";
import {
  newProgress,
  newRegimentRun,
  battleSetup,
  beginBattle,
  settleBattle,
} from "../src/expedition/campaign/progress";
import {
  addRegimentMembers,
  buyRegiment,
  sellRegiment,
} from "../src/expedition/campaign/regiments";
import { BattleEngine } from "../src/expedition/battle/engine";
import { migrateExpeditionSave } from "../src/expedition/platform/storage";
import {
  regimentPreviewMembers,
  drawRegimentPreview,
} from "../src/expedition/rendering/regiment-preview";
import type { UnitFrameCache } from "../src/expedition/rendering/unit-cache";
import { drawPixelUnit } from "../src/expedition/rendering/pixel-unit";
import { expeditionUnitVisuals } from "../src/data/unit-visuals";
import { regimentBoard } from "../src/expedition/ui/regiment-view";
import { regimentRules as R } from "../src/expedition/data/regiments";
import type { Regiment } from "../src/expedition/regiment-model";

function fixture() {
  const p = newProgress();
  p.run = newRegimentRun(p.profile, "warrior", "leader-test");
  p.run.gold = 10000;
  buyRegiment(p.run, "infantry");
  const g = p.run.regiments!.at(-1)!;
  for (const other of [...p.run.regiments!])
    if (other !== g) sellRegiment(p.run, other.regimentId);
  return { p, r: p.run, g };
}

describe("Independent regiment leaders", () => {
  it("credits the non-hero leader's own combat kill to the same group's military merit", () => {
    const { r, g } = fixture();
    const b = new BattleEngine({
      ...battleSetup(r),
      enemies: [{ kind: "infantry", count: 1 }],
    });
    const leader = b.store.units.find((u) => u.leader)!;
    const enemy = b.store.units.find((u) => u.team === 1)!;
    expect(leader.hero).toBe(false);
    expect(leader.heroKind).toBeUndefined();
    b.store.hurt(enemy, 1e6, 0, { sourceId: leader.id });
    expect(
      b.growth.regiments.find((v) => v.regimentId === g.regimentId)!.killCount,
    ).toBe(1);
  });
  it("deploys 1+10, recruits only ordinary members up to 1+50, with unique IDs and unchanged radius", () => {
    const { r, g } = fixture();
    let b = new BattleEngine(battleSetup(r));
    expect(b.store.alive[0]).toBe(11);
    expect(b.store.units.filter((u) => u.leader && u.team === 0)).toHaveLength(
      1,
    );
    expect(r.roster).toHaveLength(10);
    expect(r.roster.some((u) => u.id === g.leaderId)).toBe(false);
    const leaderId = g.leaderId;
    g.killCount = 15;
    g.level = 2;
    for (let i = 0; i < 8; i++)
      expect(addRegimentMembers(r, g.regimentId)).toBe(true);
    expect(addRegimentMembers(r, g.regimentId)).toBe(false);
    expect(g.memberSoldierIds).toHaveLength(50);
    expect(g).toMatchObject({ leaderId, killCount: 15, level: 2 });
    b = new BattleEngine(battleSetup(r));
    const friends = b.store.units.filter((u) => u.team === 0 && !u.hero);
    expect(friends).toHaveLength(51);
    expect(new Set(friends.map((u) => u.rosterId)).size).toBe(51);
    expect(new Set(friends.map((u) => `${u.x},${u.y}`)).size).toBe(51);
    expect(friends.every((u) => b.terrain.isFree(u, u.stats.radius))).toBe(
      true,
    );
    expect(friends.find((u) => u.leader)!.stats.radius).toBe(
      friends.find((u) => !u.leader)!.stats.radius,
    );
    expect(friends.every((u) => u.visualTier === 2)).toBe(true);
    expect(friends.every((u) => !("level" in u) && !("killCount" in u))).toBe(
      true,
    );
  });

  it("counts every member's kill once, equips the whole group immediately, and buffs only its own soldiers", () => {
    const { r, g } = fixture();
    buyRegiment(r, "archer");
    const b = new BattleEngine({
      ...battleSetup(r),
      enemies: [{ kind: "infantry", count: 45 }],
    });
    const leader = b.store.units.find(
      (u) => u.leader && u.rosterId === g.leaderId,
    )!;
    const member = b.store.units.find(
      (u) => u.rosterId === g.memberSoldierIds[0],
    )!;
    const other = b.store.units.find(
      (u) => u.regimentId === r.regiments![1].regimentId,
    )!;
    const hp = member.stats.hp,
      damage = member.stats.damage,
      otherHP = other.stats.hp;
    b.store.hurt(leader, 1e6, 0);
    expect(leader.hp).toBe(0);
    for (const enemy of b.store.units.filter((u) => u.team === 1)) {
      b.store.hurt(enemy, 1e6, 0, { sourceId: member.id });
      b.store.hurt(enemy, 1e6, 0, { sourceId: member.id });
    }
    expect(b.growth.regiments[0]).toMatchObject({ level: 3, killCount: 46 });
    expect(member.stats.hp / hp).toBeCloseTo(1.1);
    expect(member.stats.damage / damage).toBeCloseTo(1.06);
    expect(other.stats.hp).toBe(otherHP);
    expect(other.visualTier).toBe(1);
    expect(leader.hp).toBe(0);
    expect(
      b.store.units
        .filter((u) => u.regimentId === g.regimentId)
        .every((u) => u.visualTier === 3),
    ).toBe(true);
    expect(b.growth.snapshot()[0]).toMatchObject({
      leaderDied: true,
      casualties: 0,
    });
  });

  it("keeps the dead leader out of combat, restores its ID next battle and recovers rounded ordinary casualties", () => {
    const { p, r, g } = fixture();
    g.level = 2;
    g.killCount = 15;
    const b = new BattleEngine({
      ...battleSetup(r),
      enemies: [{ kind: "infantry", count: 1 }],
    });
    const leader = b.store.units.find((u) => u.leader)!;
    const casualty = b.store.units.find(
      (u) => u.rosterId === g.memberSoldierIds[0],
    )!;
    b.store.hurt(leader, 1e6, 0);
    b.store.hurt(casualty, 1e6, 0);
    b.step();
    expect(leader.hp).toBe(0);
    expect(b.store.deadRosterIds()).toEqual([casualty.rosterId]);
    for (const enemy of b.store.units.filter((u) => u.team === 1))
      b.store.hurt(enemy, 1e6, b.time);
    b.step();
    expect(b.result!.casualties).toBe(1);
    beginBattle(r);
    expect(settleBattle(p, b.result!)).toBe(true);
    expect(r.roster).toHaveLength(10);
    expect(g.memberSoldierIds).toHaveLength(10);
    expect(migrateExpeditionSave(p).run).toEqual(r);
    r.phase = "preparation";
    r.result = null;
    const next = new BattleEngine(battleSetup(r));
    const restored = next.store.units.find((u) => u.leader)!;
    expect(restored.rosterId).toBe(g.leaderId);
    expect(restored.hp).toBe(restored.stats.hp);
    expect(restored.visualTier).toBe(2);
    expect(next.store.units.some((u) => u.rosterId === casualty.rosterId)).toBe(
      true,
    );
    expect(next.store.alive[0]).toBe(11);
    const oldLeader = g.leaderId;
    addRegimentMembers(r, g.regimentId);
    expect(g.leaderId).toBe(oldLeader);
    expect(g.memberSoldierIds).toHaveLength(15);
    expect(
      new BattleEngine(battleSetup(r)).store.units
        .filter((u) => u.team === 0 && !u.hero)
        .every((u) => u.visualTier === 2),
    ).toBe(true);
  });

  it("migrates v5 to v6 once without losing gold, IDs or military merit; rejects leader ID corruption", () => {
    const { p, r, g } = fixture();
    g.level = 3;
    g.killCount = 42;
    const old = structuredClone(p) as unknown as {
      version: number;
      run: typeof r;
    };
    old.version = 5;
    for (const group of old.run.regiments!)
      delete (group as Partial<typeof group>).leaderId;
    const migrated = migrateExpeditionSave(old);
    expect(migrated.version).toBe(7);
    expect(migrated.run!.roster).toEqual(r.roster);
    expect(migrated.run!.gold).toBe(r.gold);
    expect(migrated.run!.regiments![0]).toMatchObject({
      level: 3,
      killCount: 42,
    });
    expect(migrateExpeditionSave(migrated)).toEqual(migrated);
    for (const id of [r.roster[0].id, -1, 1.5, migrated.run!.nextSoldierId]) {
      const bad = structuredClone(migrated);
      bad.run!.regiments![0].leaderId = id;
      expect(() => migrateExpeditionSave(bad)).toThrow();
    }
  });

  it("migrates a settled v5 casualty without giving that ordinary soldier back", () => {
    const { p, r } = fixture();
    const original = structuredClone(r.roster);
    const b = new BattleEngine(battleSetup(r));
    const casualty = original[0].id;
    b.store.hurt(
      b.store.units.find((u) => u.rosterId === casualty)!,
      1e6,
      0,
    );
    beginBattle(r);
    expect(
      settleBattle(p, {
        victory: true,
        reason: "victory",
        kills: 0,
        casualties: 1,
        deadRosterIds: [casualty],
        seconds: 1,
        regimentProgress: b.growth.snapshot(),
      }),
    ).toBe(true);
    const old = structuredClone(p) as unknown as {
      version: number;
      run: typeof r;
    };
    old.version = 5;
    old.run.roster = original.map((u) => ({
      ...u,
      wounded: u.id === casualty,
    }));
    old.run.regiments![0].memberSoldierIds = original.map((u) => u.id);
    delete (old.run.regiments![0] as Partial<Regiment>).leaderId;
    const migrated = migrateExpeditionSave(old);
    expect(migrated.run!.roster).toHaveLength(9);
    expect(migrated.run!.roster.some((u) => u.id === casualty)).toBe(false);
    expect(migrateExpeditionSave(migrated)).toEqual(migrated);
    const next = new BattleEngine(battleSetup(migrated.run!));
    expect(
      next.store.units.filter((u) => u.leader && u.team === 0),
    ).toHaveLength(1);
    expect(next.store.units.some((u) => u.rosterId === casualty)).toBe(false);
  });

  it("draws one leader plus every ordinary member in the preview using the same tier cache", () => {
    const { r, g } = fixture();
    while (g.memberSoldierIds.length < 50) addRegimentMembers(r, g.regimentId);
    g.level = 3;
    g.killCount = 40;
    const members = regimentPreviewMembers(g);
    expect(members).toHaveLength(51);
    expect(members.filter((u) => u.leader)).toHaveLength(1);
    expect(new Set(members.map((u) => `${u.x},${u.y}`)).size).toBe(51);
    const drawImage = vi.fn(),
      get = vi.fn((...args: unknown[]) => ({ tier: args[6] }));
    const canvas = {
      width: 160,
      height: 112,
      dataset: {},
      getContext: () => ({
        clearRect: vi.fn(),
        save: vi.fn(),
        restore: vi.fn(),
        scale: vi.fn(),
        drawImage,
        imageSmoothingEnabled: false,
      }),
    };
    drawRegimentPreview(canvas as unknown as HTMLCanvasElement, g, {
      get,
    } as unknown as UnitFrameCache);
    expect(drawImage).toHaveBeenCalledTimes(51);
    expect(get.mock.calls.every((args) => args[6] === 3)).toBe(true);
    expect(canvas.dataset).toEqual({ drawn: "51" });
    const board = regimentBoard(r);
    expect(board).toContain(`data-leader-portrait="${g.regimentId}"`);
    expect(board).not.toContain("50/50");
    expect(board).toContain("★★★");
    expect(R.maxMembers).toBe(50);
  });

  it("gives each troop three equipment silhouettes and leaders a distinct flag at every LOD", () => {
    for (const visual of expeditionUnitVisuals)
      for (const lod of [0, 4] as const) {
        const pictures: string[] = [];
        for (const tier of [1, 2, 3]) {
          const commands: unknown[] = [];
          const ctx = new Proxy(
            { fillStyle: "" },
            {
              get: (o, key) =>
                key === "fillStyle"
                  ? o.fillStyle
                  : (...args: unknown[]) =>
                      commands.push([key, o.fillStyle, ...args]),
              set: (o, key, value) => {
                if (key === "fillStyle") o.fillStyle = value;
                return true;
              },
            },
          );
          drawPixelUnit(
            ctx as unknown as CanvasRenderingContext2D,
            visual,
            "player",
            "idle",
            lod,
            0,
            0,
            tier,
          );
          pictures.push(JSON.stringify(commands));
          const before = commands.length;
          drawPixelUnit(
            ctx as unknown as CanvasRenderingContext2D,
            visual,
            "player",
            "idle",
            lod,
            0,
            0,
            tier,
            true,
          );
          expect(commands.length).toBeGreaterThan(before * 2);
        }
        expect(new Set(pictures).size).toBe(3);
      }
  });
});
