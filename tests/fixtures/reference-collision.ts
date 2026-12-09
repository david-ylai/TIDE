// Frozen pre-optimization collision oracle. Keep traversal and arithmetic order intact.
import { expeditionBalance as B } from "../../src/expedition/data/balance";
import type { Soldier } from "../../src/expedition/model";
import type { SoldierStore } from "../../src/expedition/battle/soldier-store";
import type { SpatialIndex } from "../../src/expedition/battle/spatial-index";
import type { BattleTerrain } from "../../src/expedition/battle/terrain";

export function referenceCollisions(
  store: SoldierStore,
  index: SpatialIndex,
  terrain: BattleTerrain,
): void {
  const pairs: Soldier[] = [];
  const neighbors: Soldier[] = [];
  const collect = () => {
    pairs.length = 0;
    index.rebuild(store.units);
    for (const u of store.units) {
      if (u.hp <= 0) continue;
      for (const team of [0, 1] as const) {
        for (const v of index.nearby(
          u.x,
          u.y,
          B.collisionBroadphaseRadius,
          team,
          neighbors,
        )) {
          if (v.id <= u.id || v.hp <= 0) continue;
          pairs.push(u, v);
        }
      }
    }
  };
  collect();
  for (let pass = 0; pass < B.collisionIterations; pass++) {
    let maxPush = 0;
    for (let i = 0; i < pairs.length; i += 2) {
      const u = pairs[i],
        v = pairs[i + 1];
      const min =
        (u.stats.radius + v.stats.radius) *
        (u.team === v.team ? B.softCollision : 1);
      let dx = v.x - u.x,
        dy = v.y - u.y;
      const d2 = dx * dx + dy * dy;
      if (d2 >= min * min) continue;
      let distance = Math.sqrt(d2);
      if (distance < 0.001) {
        dx = ((u.id + v.id) % 2 ? 1 : -1) * 0.01;
        dy = 0.01;
        distance = Math.hypot(dx, dy);
      }
      const push = (min - distance) / 2;
      maxPush = Math.max(maxPush, push);
      u.x -= (dx / distance) * push;
      u.y -= (dy / distance) * push;
      v.x += (dx / distance) * push;
      v.y += (dy / distance) * push;
      terrain.constrain(u);
      terrain.constrain(v);
    }
    if (maxPush > B.collisionRebuildPush && pass < B.collisionIterations - 1)
      collect();
  }
}
