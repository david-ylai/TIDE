import { describe, it, expect } from "vitest";
import { BattleEngine } from "../src/expedition/battle/engine";
import {
  newProgress,
  newRegimentRun,
  battleSetup,
  beginBattle,
  settleBattle,
  nextStage,
} from "../src/expedition/campaign/progress";
import {
  addRegimentMembers,
  buyRegiment,
  sellRegiment,
} from "../src/expedition/campaign/regiments";
import { regimentBattle } from "./fixtures/regiment-battle";
import { selectRunUpgrade } from "../src/expedition/campaign/rewards";
import { availableNodes, enterRoute } from "../src/expedition/campaign/routes";
import type { HeroKind } from "../src/expedition/model";

function opening(hero: HeroKind, stage: number) {
  const p = newProgress();
  const r = newRegimentRun(p.profile, hero, `v31-${hero}`);
  p.run = r;
  // Only spend existing gold, using the production recruitment action.
  const recruit = () => {
    for (const kind of ["archer", "infantry", "spearman"] as const) {
      const g = r.regiments!.find((g) => g.kind === kind)!;
      while (addRegimentMembers(r, g.regimentId)) {
        /* purchase up to available gold */
      }
    }
  };
  recruit();
  if (stage) {
    const first = new BattleEngine(battleSetup(r));
    for (let tick = 0; tick < 1800 && !first.result; tick++) {
      first.step();
      if (tick % 20 === 0) first.useSkill();
    }
    expect(first.result?.reason, failure(first)).toBe("victory");
    beginBattle(r);
    expect(settleBattle(p, first.result!)).toBe(true);
    expect(nextStage(r)).toBe(true);
    const offer = r.pendingOffer!;
    expect(selectRunUpgrade(r, offer.offerId, offer.candidates[0])).toBe(true);
    const node = availableNodes(r).find((n) => n.nodeId.endsWith(":center"))!;
    expect(enterRoute(r, node.nodeId)).toBe(true);
    recruit();
  }
  return new BattleEngine(battleSetup(r));
}
function failure(b: BattleEngine) {
  const enemy = b.store.units.filter((u) => u.hp > 0 && u.team === 1);
  return JSON.stringify({
    time: b.time,
    alive: b.store.alive,
    enemy: enemy.slice(0, 3).map((u) => ({
      id: u.id,
      kind: u.kind,
      x: Math.round(u.x),
      y: Math.round(u.y),
    })),
    commands: [...b.regimentalFormation.commands]
      .filter(([id]) => !id.startsWith("enemy"))
      .map(([id, c]) => ({
        id,
        center: c.center,
        front: c.front,
        waiting: c.waiting,
      })),
    nearest: b.store.units
      .filter((u) => u.hp > 0 && u.team === 0 && !u.hero)
      .slice(0, 4)
      .map((u) => ({
        id: u.id,
        target: u.target,
        x: Math.round(u.x),
        y: Math.round(u.y),
        intent: u.movementIntent,
        anchor: b.squads[u.squad] && [b.squads[u.squad].x, b.squads[u.squad].y],
        slot: [u.slotX, u.slotY],
      })),
  });
}
describe("Regiment command regression", () => {
  it.each([210, 600])(
    "a compact infantry and pike column from y=%i ascends the rear ramp and supports actual melee",
    (startY) => {
      const b = new BattleEngine({
        ...regimentBattle(
          [
            { kind: "infantry", count: 16 },
            { kind: "spearman", count: 16 },
          ],
          [{ kind: "archer", count: 16 }],
          "highland",
        ),
        highlandId: "narrow-rear",
      });
      for (const teamKind of ["infantry", "spearman"] as const) {
        const squads = b.squads.filter(
          (s) => s.team === 0 && s.kind === teamKind,
        );
        const x = squads.reduce((n, s) => n + s.x, 0) / squads.length,
          y = squads.reduce((n, s) => n + s.y, 0) / squads.length;
        for (const s of squads) {
          const dx = 850 - x,
            dy =
              (teamKind === "infantry"
                ? startY
                : startY + (startY < 300 ? -40 : 40)) - y;
          s.x += dx;
          s.y += dy;
          for (const id of s.members) {
            const u = b.store.require(id);
            u.x += dx;
            u.y += dy;
            u.prevX = u.x;
            u.prevY = u.y;
          }
        }
      }
      b.store.hurt(b.hero, 1e6, 0);
      let pikeDamage = 0,
        secondLine = 0,
        illegal = 0;
      const ascended = new Set<number>();
      b.events.subscribe((e) => {
        if (
          e.type !== "damage" ||
          e.observation?.source.team !== 0 ||
          e.observation.source.kind !== "spearman"
        )
          return;
        pikeDamage += e.amount;
        const { source, target } = e.observation;
        expect(b.terrain.canAttack(source, target, false)).toBe(true);
        if (
          b.store.units.some(
            (u) =>
              u.hp > 0 &&
              u.team === 0 &&
              u.kind === "infantry" &&
              Math.hypot(u.x - source.x, u.y - source.y) < 50 &&
              Math.hypot(u.x - target.x, u.y - target.y) <
                Math.hypot(source.x - target.x, source.y - target.y),
          )
        )
          secondLine++;
      });
      for (let tick = 0; tick < 800 && !b.result; tick++) {
        b.step();
        for (const u of b.store.units.filter(
          (u) => u.team === 0 && !u.hero && u.hp > 0,
        )) {
          if (b.terrain.elevation(u) === 1) ascended.add(u.id);
          if (
            !b.terrain.canMove(
              { x: u.prevX, y: u.prevY },
              u,
              u.stats.radius - 0.05,
            )
          )
            illegal++;
        }
      }
      expect(ascended.size, failure(b)).toBeGreaterThan(0);
      expect(pikeDamage, failure(b)).toBeGreaterThan(0);
      expect(secondLine, failure(b)).toBeGreaterThan(0);
      expect(illegal).toBe(0);
      expect(b.result?.reason, failure(b)).toBe("victory");
    },
  );
  it("writes every grouped squad anchor only in the march stage, even after its leader dies", () => {
    const r = newRegimentRun(newProgress().profile, "warrior", "single-writer");
    const b = new BattleEngine({
      ...battleSetup(r),
      enemies: [{ kind: "infantry", count: 12 }],
    });
    for (const leader of b.store.units.filter((u) => u.leader))
      b.store.hurt(leader, 1e6, 0);
    const writes = b.squads.map((s) => {
      let x = s.x,
        y = s.y;
      const count = { x: 0, y: 0 };
      Object.defineProperty(s, "x", {
        get: () => x,
        set: (v: number) => {
          x = v;
          count.x++;
        },
        configurable: true,
      });
      Object.defineProperty(s, "y", {
        get: () => y,
        set: (v: number) => {
          y = v;
          count.y++;
        },
        configurable: true,
      });
      return count;
    });
    b.step();
    for (const count of writes) {
      expect(count.x).toBeLessThanOrEqual(1);
      expect(count.y).toBeLessThanOrEqual(1);
    }
    expect(writes.some((w) => w.x === 1 && w.y === 1)).toBe(true);
  });
  it("grouped bridge pikes stop a real frontal cavalry charge", () => {
    const b = new BattleEngine(
      regimentBattle(
        [{ kind: "cavalry", count: 16 }],
        [{ kind: "spearman", count: 16 }],
        "bridge",
      ),
    );
    // A controlled frontal opening, not a side approach that never completes charge runup.
    for (const team of [0, 1] as const) {
      const squads = b.squads.filter((s) => s.team === team);
      const cx = squads.reduce((n, s) => n + s.x, 0) / squads.length,
        cy = squads.reduce((n, s) => n + s.y, 0) / squads.length;
      for (const s of squads) {
        const dx = 850 - cx,
          dy = (team === 0 ? 940 : 570) - cy;
        s.x += dx;
        s.y += dy;
        for (const id of s.members) {
          const u = b.store.require(id);
          u.x += dx;
          u.y += dy;
          u.prevX = u.x;
          u.prevY = u.y;
        }
      }
    }
    b.store.hurt(b.hero, 1e6, 0);
    let maxRunup = 0,
      bracing = 0,
      ready = 0;
    const contact: unknown[] = [],
      near: unknown[] = [];
    for (let tick = 0; tick < 700 && !b.result; tick++) {
      b.step();
      bracing += Number(
        [...b.regimentalFormation.commands.values()].some((c) => c.bracing),
      );
      ready += b.store.units.filter(
        (u) =>
          u.kind === "spearman" &&
          u.brace &&
          b.time >= u.brace.readyAt &&
          !u.moving,
      ).length;
      for (const u of b.store.units.filter((u) => u.team === 0 && u.hp > 0)) {
        maxRunup = Math.max(maxRunup, u.chargeDistance);
        const e = b.index.nearest(u, 100);
        if (e && contact.length < 3)
          contact.push({
            time: b.time,
            d: Math.hypot(e.x - u.x, e.y - u.y),
            charge: u.chargeDistance,
            heading: e.heading,
            moving: e.moving,
            brace: e.brace,
          });
        if (e && Math.hypot(e.x - u.x, e.y - u.y) < 40 && near.length < 5)
          near.push({
            time: b.time,
            d: Math.hypot(e.x - u.x, e.y - u.y),
            charge: u.chargeDistance,
            readyAt: e.brace?.readyAt,
            moving: e.moving,
            headings: [u.heading, e.heading],
            xy: [u.x, u.y, e.x, e.y],
          });
      }
    }
    expect(
      b.statistics.cavalry[0].bracedStops,
      JSON.stringify({
        maxRunup,
        bracing,
        ready,
        contact,
        near,
        stats: b.statistics.cavalry,
      }),
    ).toBeGreaterThan(0);
    expect(
      b.store.units.every((u) => b.terrain.isFree(u, u.stats.radius - 0.05)),
    ).toBe(true);
  });
  it("grouped cavalry still complete a flank and damage the real bow backline", () => {
    const r = newRegimentRun(newProgress().profile, "warrior", "group-flank");
    r.gold = 1000;
    buyRegiment(r, "cavalry");
    const g = r.regiments!.at(-1)!;
    for (const other of [...r.regiments!])
      if (other !== g) sellRegiment(r, other.regimentId);
    const b = new BattleEngine({
      ...battleSetup(r),
      enemies: [
        { kind: "infantry", count: 16 },
        { kind: "archer", count: 16 },
      ],
    });
    b.store.hurt(b.hero, 1e6, 0);
    let bypass = false;
    for (let tick = 0; tick < 700 && !b.result; tick++) {
      b.step();
      bypass ||= b.store.units.some(
        (u) => u.team === 0 && u.raid?.phase === "bypass",
      );
    }
    expect(bypass, failure(b)).toBe(true);
    expect(
      b.statistics.cavalry[0].ridersHittingArchers,
      failure(b),
    ).toBeGreaterThan(0);
  });
  it.each(["warrior", "ranger", "mage"] as const)(
    "short captured remnant geometry resolves: %s",
    (hero) => {
      const r = newRegimentRun(newProgress().profile, hero, `v31-${hero}`);
      const b = new BattleEngine({
        ...battleSetup(r),
        terrain: "plains",
        highlandId: undefined,
        enemies: [{ kind: "archer", count: 3 }],
      });
      const centers = [
        [1121, 523],
        [1140, 63],
        [882, 124],
      ];
      for (const [i, g] of r.regiments!.entries()) {
        const command = b.regimentalFormation.commands.get(g.regimentId)!;
        for (const s of b.squads.filter((s) => s.regimentId === g.regimentId)) {
          const offset = command.squadOffsets.get(s.id)!;
          s.x = centers[i][0] + offset.x;
          s.y = centers[i][1] + offset.y;
          for (const id of s.members) {
            const u = b.store.require(id);
            u.x = s.x + u.slotX;
            u.y = s.y + u.slotY;
            u.prevX = u.x;
            u.prevY = u.y;
          }
        }
      }
      b.store.hurt(b.hero, 1e6, 0);
      const points = [
        [1235, 501],
        [1209, 457],
        [1096, 405],
      ];
      b.store.units
        .filter((u) => u.team === 1 && !u.leader)
        .forEach((u, i) =>
          Object.assign(u, {
            x: points[i][0],
            y: points[i][1],
            prevX: points[i][0],
            prevY: points[i][1],
          }),
        );
      for (const u of b.store.units.filter((u) => u.team === 1 && u.leader))
        b.store.hurt(u, 1e6, 0);
      for (let tick = 0; tick < 800 && !b.result; tick++) b.step();
      expect(b.result?.reason, failure(b)).toBe("victory");
    },
  );
  it.each([
    ["warrior", 0],
    ["ranger", 1],
    ["mage", 1],
  ] as const)(
    "%s stage %i re-engages surviving bowmen without a timeout",
    (hero, stage) => {
      const b = opening(hero, stage);
      for (let tick = 0; tick < 1800 && !b.result; tick++) {
        b.step();
        if (tick % 20 === 0) b.useSkill();
      }
      expect(b.result?.reason, failure(b)).toBe("victory");
    },
  );
});
