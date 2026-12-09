import { describe, it, expect } from "vitest";
import {
  newRegimentRun,
  newProgress,
  battleSetup,
} from "../src/expedition/campaign/progress";
import { BattleEngine } from "../src/expedition/battle/engine";
import { routeRules as R } from "../src/expedition/data/routes";
import { troops } from "../src/expedition/data/balance";

describe("V3.1 real enemy horde", () => {
  it.each(Array.from({ length: 15 }, (_, i) => i))(
    "stage %i deploys exactly three old armies with weaker individuals",
    (stage) => {
      const run = newRegimentRun(
        newProgress().profile,
        "warrior",
        "horde-count",
      );
      run.stage = stage;
      run.route!.currentMapNodeId = `${stage}:center`;
      const b = new BattleEngine(battleSetup(run)),
        enemy = b.store.units.filter((u) => u.team === 1),
        original = Math.round(R.expectedArmy[stage] * R.enemyRatios[stage]);
      const leaderCount = b.setup.enemies.reduce(
        (n, g) => n + Math.ceil(g.count / 50),
        0,
      );
      expect(enemy.filter((u) => !u.leader)).toHaveLength(original * 3);
      expect(enemy.filter((u) => u.leader)).toHaveLength(leaderCount);
      expect(b.store.alive[1]).toBe(original * 3 + leaderCount);
      const normal = enemy.filter((u) => !u.leader).at(-1)!;
      expect(normal.stats.hp / troops[normal.kind].hp).toBeCloseTo(
        R.enemyHealth[Math.floor(stage / 5)] * R.enemyHorde.health,
      );
      expect(normal.stats.damage / troops[normal.kind].damage).toBeCloseTo(
        R.enemyDamage[Math.floor(stage / 5)] * R.enemyHorde.damage,
      );
      expect(normal.stats.armor).toBeCloseTo(
        troops[normal.kind].armor * R.enemyArmor * R.enemyHorde.armor,
      );
      expect(normal.stats.speed).toBe(troops[normal.kind].speed);
      expect(enemy.every((u) => b.terrain.isFree(u, u.stats.radius))).toBe(
        true,
      );
      expect(new Set(enemy.map((u) => `${u.x},${u.y}`)).size).toBe(
        enemy.length,
      );
      const guards = enemy.filter((u) => u.garrison);
      expect(guards.filter((u) => !u.leader).length).toBeLessThanOrEqual(100);
      expect(guards.filter((u) => u.leader).length).toBeLessThanOrEqual(2);
      expect(
        new Set(guards.map((u) => u.garrison!.regimentId)).size,
      ).toBeLessThanOrEqual(2);
      for (let i = 0; i < 5; i++) b.step();
      expect(b.store.alive[1] + b.store.dead[1]).toBe(
        original * 3 + leaderCount,
      );
    },
  );
});
