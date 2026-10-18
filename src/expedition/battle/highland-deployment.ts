import type { Squad } from "../model";
import type { SoldierStore } from "./soldier-store";
import type { BattleTerrain } from "./terrain";

export function deployHighlandGuards(
  squads: Squad[],
  store: SoldierStore,
  terrain: BattleTerrain,
): void {
  const highland = terrain.highland;
  if (!highland) return;
  const archers = store.units
    .filter((u) => u.team === 1 && u.kind === "archer")
    .slice(0, highland.maxRegiments * highland.regimentSize);
  archers.forEach((u, i) => {
    const group = Math.floor(i / highland.regimentSize),
      n = i % highland.regimentSize,
      center = highland.guardCenters[group];
    u.x = center.x + ((n % 7) - 3) * 11;
    u.y = center.y + Math.floor(n / 7) * 11;
    u.prevX = u.x;
    u.prevY = u.y;
    u.garrison = {
      regimentId: `highland-archers-${group}`,
      home: { x: u.x, y: u.y },
    };
    if (!terrain.isFree(u, u.stats.radius))
      throw new Error("Invalid highland guard deployment");
  });
  const pitch = 14,
    ground = store.units.filter((u) => u.team === 1 && !u.garrison);
  let x = 70,
    y = terrain.world.enemyFrontY;
  for (const u of ground) {
    let attempts = 0;
    while (
      !terrain.isFree({ x, y }, u.stats.radius) ||
      terrain.elevation({ x, y }) > 0
    ) {
      x += pitch;
      if (x > terrain.world.width - 70) {
        x = 70;
        y -= pitch;
      }
      if (++attempts > 100000 || y < 20)
        throw new Error("No safe ground defender deployment");
    }
    u.x = x;
    u.y = y;
    u.prevX = x;
    u.prevY = y;
    x += pitch;
    if (x > terrain.world.width - 70) {
      x = 70;
      y -= pitch;
    }
  }
  for (const squad of squads.filter((s) => s.team === 1)) {
    const members = squad.members.map((id) => store.require(id));
    squad.x = members.reduce((n, u) => n + u.x, 0) / members.length;
    squad.y = members.reduce((n, u) => n + u.y, 0) / members.length;
  }
}
