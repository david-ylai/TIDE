// Node-only smoke test of the V4 landscape proxy and procedural sprite cache.
// Capture the rotation when the spearhead rectangle is actually painted.
import assert from "node:assert/strict";
import { landscape } from "../src/idlearmy/trial/battle-screen.ts";
import { UnitFrameCache } from "../src/expedition/rendering/unit-cache.ts";
import { step0902SpearTrial } from "../src/idlearmy/data/v43-tactics.ts";
import { fixedBattle } from "./step08-scenes.ts";

function canvas() {
  let angle = 0;
  const stack = [];
  const ctx = {
    translate() {},
    save() { stack.push(angle); },
    restore() { angle = stack.pop(); },
    rotate(a) { angle += a; },
    fillRect(x, y, w, h) {
      if (x === 6 && w === 4 && h === 5 && y <= -21) this.tip = angle;
    },
  };
  return { getContext: () => ctx };
}

globalThis.document = { createElement: canvas };
try {
  const cache = new UnitFrameCache();
  await cache.ready;
  const battle = fixedBattle("G7", 43, step0902SpearTrial);
  const map = landscape(battle.view);
  for (const team of [0, 1]) {
    const u = battle.store.units.find(u => u.kind === "spearman" && u.team === team);
    const projected = map.store.units[u.id];
    for (let i = 0; i < 8; i++) {
      const h = i * Math.PI / 4, x = Math.sin(h), y = -Math.cos(h);
      Object.assign(u, { moving: true, prevX: u.x - x, prevY: u.y - y,
        intendedTravel: { x, y }, heading: h + Math.PI, target: -1, attackAt: -1 });
      for (let lod = 0; lod <= 4; lod++) {
        const frame = cache.get("spearman", team, "walk", lod, .4, projected.heading, projected.visualTier);
        const tip = frame.getContext("2d").tip;
        assert(Math.cos(tip - Math.atan2(x, -y) - Math.PI / 2) > .9999);
      }
    }
  }
} finally {
  delete globalThis.document;
}
