import { describe, expect, it } from "vitest";
import type { Point, Soldier, Team, UnitKind } from "../src/battle-core/domain";
import { ArmyBattle } from "../src/idlearmy/battle/army-battle";
import { idleArmyRuntime } from "../src/idlearmy/battle/runtime";
import { idleArmyPrototypeRules as rules } from "../src/idlearmy/data/prototype-battle-rules";
import { sandboxSetup } from "../src/idlearmy/data/sandbox";

const { spatialIndex: { SpatialIndex }, soldierStore: { SoldierStore },
  terrain: { BattleTerrain }, localTargeting: { localMeleeTarget } } = idleArmyRuntime.kernel;
const ids = (units: readonly Soldier[]) => units.map((u) => u.id).sort((a, b) => a - b);
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const opposing = (side: Team) => side === 0 ? 1 : 0;

function linearBoxes(living: readonly Soldier[], point: Point, range: number, team: Team) {
  return living.filter(({ x, y, stats: { radius }, team: side }) =>
    side === team && x - radius <= point.x + range && x + radius >= point.x - range &&
      y - radius <= point.y + range && y + radius >= point.y - range,
  );
}

function linearNearest(units: readonly Soldier[], source: Soldier, range: number, favorArchers = false, kind?: UnitKind) {
  const candidates = units.filter((u) => u.hp > 0 && u.team !== source.team &&
    (kind === undefined || u.kind === kind) && distance(source, u) <= range);
  const cost = (u: Soldier) => distance(source, u) * (favorArchers && u.kind === "archer" ? 0.75 : 1);
  const best = Math.min(...candidates.map(cost));
  return candidates.filter((u) => cost(u) === best);
}

describe("R031 RBush and linear reference", () => {
  it.each([0, 1] as const)("R031-A/B: side %s has inclusive AABB candidates but exact circular nearest", (side) => {
    const store = new SoldierStore(), index = new SpatialIndex();
    const enemySide = opposing(side);
    const unit = store.add("infantry", side, 100, 100);
    const diagonal = store.add("archer", enemySide, 109, 109, { stats: { radius: 4 } });
    const touching = store.add("archer", enemySide, 114, 100, { stats: { radius: 4 } });
    const inRange = store.add("spearman", enemySide, 103, 104);
    const centered = store.add("cavalry", enemySide, 100, 100);
    const sameTeam = store.add("cavalry", side, 104, 100);
    const dead = store.add("infantry", enemySide, 99, 100);
    store.hurt(dead, dead.hp, 0);
    index.rebuild(store.units);
    const living = store.units.filter((u) => u.hp > 0);

    for (const radius of [0, 5, 10, 14, 16, 20]) {
      for (const team of [0, 1] as const) {
        const scratch = [sameTeam];
        const result = index.nearby(100, 100, radius, team, scratch);
        expect(result).toBe(scratch);
        expect(ids(result)).toEqual(ids(linearBoxes(living, unit, radius, team)));
      }
      for (const kind of [undefined, "infantry", "spearman", "archer", "cavalry"] as const)
        for (const prefer of [false, true]) {
          const expected = linearNearest(living, unit, radius, prefer, kind);
          const chosen = index.nearest(unit, radius, prefer, kind);
          if (expected.length) expect(expected).toContain(chosen);
          else expect(chosen).toBeUndefined();
        }
    }
    const nearby = index.nearby(100, 100, 10, enemySide);
    expect(nearby).toContain(diagonal);
    expect(nearby).toContain(touching);
    expect(nearby).not.toContain(dead);
    expect(nearby).not.toContain(sameTeam);
    expect(index.nearest(unit, 10, false, "archer")).toBeUndefined();
    expect(index.nearest(unit, 5, false, "spearman")).toBe(inRange);
    expect(index.nearest(unit, 0, false)).toBe(centered);
  });

  it("R031-B: archer preference changes the score, not circular eligibility or equal-score rules", () => {
    const store = new SoldierStore(), index = new SpatialIndex();
    const unit = store.add("cavalry", 0, 100, 100);
    const infantry = store.add("infantry", 1, 115, 100);
    const archer = store.add("archer", 1, 118, 100);
    store.add("infantry", 1, 85, 100);
    index.rebuild(store.units);
    // Equal score is deliberately not tied to linear input order.
    expect(linearNearest(store.units, unit, 20)).toHaveLength(2);
    expect(linearNearest(store.units, unit, 20)).toContain(index.nearest(unit, 20));
    expect(index.nearest(unit, 20, true)).toBe(archer);
    expect(index.nearest(unit, 17, true)).not.toBe(archer);
    expect(index.nearest(unit, 20, true, "infantry")).toBeDefined();
    expect(linearNearest(store.units, unit, 20)).toContain(infantry);
  });

  it("R031-B: rebuild refreshes moved bodies and drops deaths; nearest ignores stale dead candidates", () => {
    const store = new SoldierStore(), index = new SpatialIndex();
    const unit = store.add("infantry", 0, 100, 100);
    const moving = store.add("infantry", 1, 170, 100);
    const dead = store.add("archer", 1, 105, 100);
    index.rebuild(store.units);
    moving.x = 114;
    store.hurt(dead, dead.hp, 0);

    expect(index.nearby(100, 100, 20, 1)).toEqual([dead]); // Snapshot broadphase.
    expect(index.nearest(unit, 20)).toBeUndefined();
    index.rebuild(store.units);
    expect(ids(index.nearby(100, 100, 20, 1))).toEqual(ids(linearBoxes([unit, moving], unit, 20, 1)));
    expect(index.nearby(170, 100, 5, 1)).toHaveLength(0);
    expect(index.nearest(unit, 20)).toBe(moving);
    index.rebuild([]);
    expect(index.nearby(100, 100, 20, 1)).toHaveLength(0);
  });

  it("R031-B: melee targeting matches the linear score and updates target claims", () => {
    const store = new SoldierStore(), index = new SpatialIndex();
    const terrain = new BattleTerrain("plains");
    const source = store.add("infantry", 0, 300, 500);
    const ally = store.add("spearman", 0, 300, 510);
    const crowded = store.add("infantry", 1, 300, 470);
    const alternative = store.add("infantry", 1, 303, 460);
    store.add("spearman", 1, 300, 525);
    store.add("archer", 1, 300, 405); // Within local engage, outside the slot leash.
    ally.target = crowded.id;
    index.rebuild(store.units);
    index.prepareTargetClaims(store.units);
    const { balance, ai } = rules;
    const slot = { x: source.x, y: source.y };
    const score = (other: Soldier) => distance(other, source) +
      store.units.filter((u) => u !== source && u.hp > 0 && u.target === other.id).length * ai.targetClaimPenalty +
      (other.y - source.y > source.stats.radius ? ai.targetBehindPenalty : 0) +
      Math.abs(other.x - slot.x) * ai.targetLanePenalty;
    const eligible = store.units.filter((u) => u.team !== source.team && u.hp > 0 &&
      distance(u, source) <= balance.localEngage && distance(u, slot) <= balance.slotLeash);
    eligible.sort((a, b) => score(a) - score(b) || a.id - b.id);
    const chosen = localMeleeTarget(source, slot, index, terrain);
    expect(chosen).toBe(eligible[0]);
    expect(chosen).toBe(alternative);
    index.changeTarget(source, alternative.id);
    index.changeTarget(ally, alternative.id);
    expect(index.targetClaims(crowded.id)).toBe(0);
    expect(index.targetClaims(alternative.id)).toBe(2);
  });

  it("R031-B: actual ranged movement acquires and reacquires the linear nearest live target", () => {
    const battle = new ArmyBattle(sandboxSetup("contact"));
    const archer = battle.armies[0].formations[1].soldiers[0];
    const [first, second] = battle.armies[1].formations[0].soldiers;
    for (const enemy of battle.store.units)
      if (enemy.team === 1 && enemy !== first && enemy !== second)
        battle.store.hurt(enemy, enemy.hp, 0);
    Object.assign(archer, { x: 450, y: 600, thinkAt: 0 });
    Object.assign(first, { x: 440, y: 470 });
    Object.assign(second, { x: 449, y: 440 });
    const acquire = () => {
      const expected = linearNearest(battle.store.units, archer, battle.terrain.attackRange(archer));
      expect(expected).toHaveLength(1);
      battle.step();
      expect(archer.target).toBe(expected[0].id);
    };
    acquire();
    expect(archer.target).toBe(first.id);
    battle.store.hurt(first, first.hp, battle.time);
    archer.thinkAt = 0;
    acquire();
    expect(archer.target).toBe(second.id);
  });
});
