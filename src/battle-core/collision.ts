import type { Soldier } from "./domain";
import type { SoldierStore } from "./soldier-store";
import type { SpatialIndex } from "./spatial-index";
import type { BattleTerrain } from "./terrain";
import type { BattleRules } from "./rules";

export function createCollision(
  rules: BattleRules,
) {
  const { balance: B } = rules;

  interface CollisionWorkspace {
    pairs: Soldier[];
    minimum: number[];
  }

  // Reused only within a battle. Weak ownership releases the high-water buffers
  // with its store; no logical soldier or collision pair is sampled or omitted.
  const workspaces = new WeakMap<SoldierStore, CollisionWorkspace>();

  function resolveCollisions(
    store: SoldierStore,
    index: SpatialIndex,
    terrain: BattleTerrain,
    opposingContactScale = 1,
    line?: import("./contact-line").ContactPlanner,
  ): void {
    let workspace = workspaces.get(store);
    if (!workspace) {
      workspace = { pairs: [], minimum: [] };
      workspaces.set(store, workspace);
    }
    const { pairs, minimum } = workspace;
    let pairCount = 0;
    const openTerrain =
      !terrain.highland && terrain.definition.obstacles.length === 0;
    const sweep = !openTerrain && terrain.traversal?.sweptTerrain;
    const collect = () => {
      pairCount = 0;
      index.rebuild(store.units);
      for (const u of store.units) {
        if (u.hp <= 0) continue;
        for (const team of [0, 1] as const) {
          for (const {unit:v} of index.nearbyEntries(
            u.x,
            u.y,
            B.collisionBroadphaseRadius,
            team,
          )) {
            if (v.id <= u.id || v.hp <= 0) continue;
            pairs[pairCount * 2] = u;
            pairs[pairCount * 2 + 1] = v;
            minimum[pairCount++] = u.team === v.team
              ? (terrain.friendlyRadius(u) + terrain.friendlyRadius(v)) * B.softCollision
              : (u.stats.radius + v.stats.radius) * opposingContactScale;
          }
        }
      }
    };
    collect();
    // Reuse a conservative broadphase; retain the configured separation limit.
    for (let pass = 0; pass < B.collisionIterations; pass++) {
      let maxPush = 0;
      let contact = false;
      for (let i = 0; i < pairCount; i++) {
        const u = pairs[i * 2],
          v = pairs[i * 2 + 1];
        const min = minimum[i];
        let dx = v.x - u.x,
          dy = v.y - u.y;
        const d2 = dx * dx + dy * dy;
        if (d2 >= min * min) continue;
        contact = true;
        let distance = Math.sqrt(d2);
        if (distance < 0.001) {
          dx = ((u.id + v.id) % 2 ? 1 : -1) * 0.01;
          dy = 0.01;
          distance = Math.hypot(dx, dy);
        }
        const push = (min - distance) / 2;
        maxPush = Math.max(maxPush, push);
        const fromU = sweep ? { x: u.x, y: u.y } : undefined;
        const fromV = sweep ? { x: v.x, y: v.y } : undefined;
        // Only a lower-priority incoming replacement yields, and only into free terrain.
        let share=1;
        if (rules.soldierAI?.frontRank && line && u.team===v.team) {
          const yields=(a:Soldier,b:Soldier,sign:number)=>a.moving && line.get(a.id)?.role==="fill" &&
            !line.protectedFront?.(a.id) && line.protectedFront?.(b.id) &&
            terrain.canMove(a,{x:a.x+sign*dx/distance*push*2,y:a.y+sign*dy/distance*push*2},a.stats.radius);
          if(yields(u,v,-1)) share=2;
          else if(yields(v,u,1)) share=0;
        }
        u.x -= (dx / distance) * push*share;
        u.y -= (dy / distance) * push*share;
        v.x += (dx / distance) * push*(2-share);
        v.y += (dy / distance) * push*(2-share);
        // On an obstacle-free map an in-bounds projection is an exact no-op.
        // Highland segment constraints always run, even when the endpoint is free.
        if (!openTerrain || !terrain.isFree(u, u.stats.radius))
          terrain.constrain(u, fromU);
        if (!openTerrain || !terrain.isFree(v, v.stats.radius))
          terrain.constrain(v, fromV);
      }
      // An entire pass with no contacts writes no positions. Repeating
      // that same pair list would give exactly the same empty pass.
      if (!contact) break;
      if (maxPush > B.collisionRebuildPush && pass < B.collisionIterations - 1)
        collect();
    }
  }

  return { resolveCollisions };
}
