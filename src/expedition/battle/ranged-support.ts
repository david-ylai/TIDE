import { expeditionBalance as B } from "../data/balance";
import { formations } from "../data/formations";
import { formationHalfWidth } from "./formation-layout";
import type { Point, Soldier } from "../model";
import type { SoldierStore } from "./soldier-store";
import type { SquadPosition } from "./squad-tactics";
import type { BattleTerrain } from "./terrain";
import { rangedRanges } from "./ranged-distance";

interface Screen {
  guard: Soldier;
  enemy: Soldier;
}
interface SupportPosition extends Point {
  closing: boolean;
}

/** Rear slots may close up behind a fighting screen without moving the main formation anchor. */
export function rangedSupportPositions(
  positions: readonly SquadPosition[],
  store: SoldierStore,
  terrain: BattleTerrain,
  anchors?: readonly Point[],
): Map<number, SupportPosition> {
  const screens: [Screen[], Screen[]] = [[], []];
  for (const guard of store.units) {
    if (
      guard.hp <= 0 ||
      guard.hero ||
      guard.kind === "archer" ||
      guard.kind === "cavalry"
    )
      continue;
    const enemy = store.get(guard.target);
    if (
      enemy &&
      enemy.hp > 0 &&
      enemy.team !== guard.team &&
      Math.hypot(enemy.x - guard.x, enemy.y - guard.y) <= B.meleeHoldRange
    )
      screens[guard.team].push({ guard, enemy });
  }
  const goals = new Map<number, SupportPosition>();
  const mainSquads = positions
    .filter((p) => p.squad.kind !== "cavalry")
    .map((p) => p.squad);
  const halfWidths = [
    formationHalfWidth(mainSquads, 0),
    formationHalfWidth(mainSquads, 1),
  ];
  for (const p of positions) {
    const { squad, living } = p;
    if (squad.kind !== "archer" || !screens[squad.team].length) continue;
    const screen = screens[squad.team].reduce((best, s) => {
      const cost = (v: Screen) =>
        (v.enemy.x - p.x) ** 2 + (v.enemy.y - p.y) ** 2;
      return cost(s) < cost(best) ||
        (cost(s) === cost(best) && s.guard.id < best.guard.id)
        ? s
        : best;
    });
    const direction = squad.team === 0 ? 1 : -1;
    const reach =
      Math.min(
        ...living.map(
          (u) => rangedRanges(u, terrain.sample(u.x, u.y).range).preferredRange,
        ),
      ) - B.steeringClearance;
    const depth = Math.max(...living.map((u) => u.slotY * direction));
    const halfRow = Math.max(...living.map((u) => Math.abs(u.slotX)));
    const lane = Math.max(0, reach - depth - halfRow);
    const desiredX = Math.max(
      screen.enemy.x - lane,
      Math.min(screen.enemy.x + lane, squad.x),
    );
    const halfWidth =
      Math.max(
        (B.width * formations[squad.formation].widthRatio) / 2,
        halfWidths[squad.team],
      ) - halfRow;
    const centerX = anchors?.[squad.team].x ?? B.width / 2;
    const x = Math.max(
      centerX - halfWidth,
      Math.min(
        centerX + halfWidth,
        Math.max(
          squad.x - B.slotLeash,
          Math.min(squad.x + B.slotLeash, desiredX),
        ),
      ),
    );
    // Account for the entire squad's depth and diagonal distance, not just its leading archer.
    const shootingY = Math.min(
      ...living.map((u) => {
        const dx = x + u.slotX - screen.enemy.x;
        const distanceY = Math.sqrt(Math.max(0, reach * reach - dx * dx));
        return screen.enemy.y * direction + distanceY - u.slotY * direction;
      }),
    );
    const guardedY = screen.guard.y * direction + B.archerRetreatDistance;
    const closing = living.some((u) => {
      const target = store.get(u.target);
      return (
        !target ||
        target.hp <= 0 ||
        Math.hypot(target.x - u.x, target.y - u.y) >
          u.stats.range * terrain.sample(u.x, u.y).range + target.stats.radius
      );
    });
    goals.set(squad.id, {
      x,
      y:
        Math.max(guardedY, Math.min(squad.y * direction, shootingY)) *
        direction,
      closing,
    });
  }
  return goals;
}
