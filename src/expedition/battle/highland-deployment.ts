import type { Squad } from "../model";
import type { SoldierStore } from "./soldier-store";
import type { BattleTerrain } from "./terrain";
import { highlands } from "../data/highlands";

export function deployHighlandGuards(
  squads: Squad[],
  store: SoldierStore,
  terrain: BattleTerrain,
): void {
  const highland = terrain.highland && terrain.highland.id !== "single-front" && highlands[terrain.highland.id];
  if (!highland) return;
  if (squads.some((s) => s.team === 1 && s.regimentId)) {
    const groups = [
      ...new Set(
        squads
          .filter((s) => s.team === 1 && s.kind === "archer")
          .map((s) => s.regimentId!),
      ),
    ].slice(0, highland.maxRegiments);
    for (const [group, regimentId] of groups.entries()) {
      const members = store.units.filter(
        (u) => u.team === 1 && u.regimentId === regimentId,
      );
      const center = highland.guardCenters[group];
      for (const [i, u] of members.entries()) {
        u.x = center.x + ((i % 7) - 3) * 11;
        u.y = center.y + Math.floor(i / 7) * 11;
        u.prevX = u.x;
        u.prevY = u.y;
        u.garrison = { regimentId, home: { x: u.x, y: u.y } };
        if (!terrain.isFree(u, u.stats.radius))
          throw new Error("Invalid highland regiment deployment");
      }
      for (const squad of squads.filter((s) => s.regimentId === regimentId)) {
        const living = squad.members.map((id) => store.require(id));
        squad.x = living.reduce((n, u) => n + u.x, 0) / living.length;
        squad.y = living.reduce((n, u) => n + u.y, 0) / living.length;
        squad.deploymentSlots = living.map((u) => ({
          x: u.x - squad.x,
          y: u.y - squad.y,
        }));
        squad.slots = squad.deploymentSlots;
        living.forEach((u, i) => {
          u.slotIndex = i;
          u.slotX = squad.slots![i].x;
          u.slotY = squad.slots![i].y;
        });
        squad.home = squad.deploymentHome = {
          x: squad.x - terrain.world.width / 2,
          y: squad.y - (terrain.world.height - terrain.world.frontY),
        };
      }
    }
    return;
  }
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
