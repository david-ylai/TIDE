import { expect, it } from "vitest";
import { normalFormationGeometry } from "../src/idlearmy/battle/formation-geometry";
import { ScenarioBattle } from "../src/idlearmy/battle/scenario-battle";
import { bridgeClearance, bridgeLaneWidth, bridgeWidths, formationBridgeConfigurations } from "../src/idlearmy/data/formation-bridges";
import { sandboxScenario } from "../src/idlearmy/data/sandbox";

it("sizes all four uninterrupted deck widths for a fully deployed formation and officer", () => {
  expect(bridgeLaneWidth).toBe(100);
  for (const lanes of bridgeWidths) {
    const { limits, rules } = formationBridgeConfigurations[lanes - 1];
    const [west, east] = rules.terrains.bridge.obstacles;
    expect(east.x - (west.x + west.width)).toBe(lanes * bridgeLaneWidth);
    expect([east.y, east.height]).toEqual([west.y, west.height]);
    for (const tier of Object.values(limits.tiers)) for (const profile of Object.values(rules.unitProfiles)) {
      const { width } = normalFormationGeometry(tier.soldierLimit + 1, profile.radius);
      expect(width + 2 * profile.radius).toBeLessThan(bridgeLaneWidth);
    }
  }
});

it.each([1, 2, 4] as const)("walks real formations through bridge of width %i", lanes => {
  const scene = new ScenarioBattle(sandboxScenario(`bridge:B${lanes}`));
  const b = scene.battle;
  const { left, right, north, south } = bridgeClearance(lanes);
  const groups = b.armies[0].formations.map(() => ({
    entry: 0, exit: 0, entered: new Set<number>(), crossed: new Set<number>(), hits: new Set<number>(),
    wait: 0, exitSpan: 0, exitDepth: 0,
  }));
  const blue = b.store.units.filter(u => u.team === 0);
  const stationary = new Map<number, number>();
  const group = (squad: number) => groups[squad];
  let queued = 0, illegal = 0, parallel = 0, redInBridge = 0;
  b.events.subscribe(e => {
    if (e.type === "damage" && e.observation?.source.team === 0 && e.sourceId !== null && e.amount > 0)
      group(b.store.require(e.sourceId).squad!)?.hits.add(e.sourceId);
  });
  while (b.acceptsCommands && b.tick < 420) {
    scene.advance();
    const inBridge = new Set<number>();
    for (const u of blue) {
      if (u.hp <= 0) continue;
      const g = group(u.squad!), r = u.stats.radius;
      if (!b.terrain.canMove({ x: u.prevX, y: u.prevY }, u, r)) illegal++;
      if (b.terrain.passages?.goals.has(u.id)) queued++;
      if (u.y + r < south && u.y - r > north && u.x - r >= left && u.x + r <= right) {
        g.entry ||= b.tick;
        g.entered.add(u.id);
        inBridge.add(u.squad!);
      }
      if (g.entered.has(u.id) && u.y + r < north && !g.crossed.has(u.id)) {
        g.crossed.add(u.id);
        g.exit ||= b.tick;
        if (g.crossed.size === 26) {
          const peers = blue.filter(peer => peer.squad === u.squad);
          g.exitSpan = Math.round(Math.max(...peers.map(p => p.x + p.stats.radius)) - Math.min(...peers.map(p => p.x - p.stats.radius)));
          g.exitDepth = Math.round(Math.max(...peers.map(p => p.y + p.stats.radius)) - Math.min(...peers.map(p => p.y - p.stats.radius)));
        }
      }
      if (g.crossed.has(u.id)) continue;
      if (u.y >= north) {
        const wait = Math.hypot(u.x - u.prevX, u.y - u.prevY) < 0.05 ? (stationary.get(u.id) ?? 0) + 1 : 0;
        stationary.set(u.id, wait);
        g.wait = Math.max(wait, g.wait);
      }
    }
    parallel = Math.max(parallel, inBridge.size);
    if (b.store.units.some(u => u.team === 1 && u.hp > 0 && u.y + u.stats.radius >= north)) redInBridge++;
  }
  console.info("C310", JSON.stringify({ lanes, queued, illegal, parallel, redInBridge,
    groups: groups.map(g => ({ ...g, entered: g.entered.size, crossed: g.crossed.size, hits: g.hits.size })) }));
  scene.dispose();
  expect(redInBridge + queued + illegal).toBe(0);
  expect(parallel).toBeGreaterThanOrEqual(lanes);
  for (const g of groups) {
    expect(g.wait).toBeLessThan(35);
    expect(g.entered.size).toBe(26);
    expect(g.crossed.size).toBe(26);
    expect(g.hits.size).toBeGreaterThanOrEqual(13);
    expect(g.exitSpan).toBeGreaterThan(35);
  }
});
