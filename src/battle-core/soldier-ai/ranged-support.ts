import type { Point, Soldier } from "../domain";
import type { SoldierStore } from "../soldier-store";
import type { SquadPosition } from "../squad-tactics";
import type { BattleTerrain } from "../terrain";
import type { createFormationLayout } from "../formation-layout";
import type { createRangedDistance } from "./ranged-distance";
import type { BattleRules } from "../rules";

export function createRangedSupport(
  rules: BattleRules,
  formationLayout: ReturnType<typeof createFormationLayout>,
  rangedDistance: ReturnType<typeof createRangedDistance>,
) {
  const { balance: B, formations } = rules;
  const { formationHalfWidth } = formationLayout;
  const { rangedRanges } = rangedDistance;

  interface Screen {
    guard: Soldier;
    enemy: Soldier;
  }
  interface SupportPosition extends Point {
    closing: boolean;
  }

  /** Rear slots may close up behind a fighting screen without moving the main formation anchor. */
  function rangedSupportPositions(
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
    const bySquad = new Map(positions.map((p) => [p.squad.id, p]));
    const rangedRemnants = [0, 1].map((team) => {
      const enemies = positions.filter((p) => p.squad.team !== team);
      return (
        (terrain.world.width > B.width || terrain.world.height > B.height) &&
        enemies.length > 0 &&
        enemies.every((p) => p.squad.kind === "archer")
      );
    });
    for (const p of positions) {
      const { squad, living } = p;
      if (squad.kind !== "archer") continue;
      const screen = screens[squad.team].length
        ? screens[squad.team].reduce((best, s) => {
            const cost = (v: Screen) =>
              (v.enemy.x - p.x) ** 2 + (v.enemy.y - p.y) ** 2;
            return cost(s) < cost(best) ||
              (cost(s) === cost(best) && s.guard.id < best.guard.id)
              ? s
              : best;
          })
        : undefined;
      // Without a hostile melee screen, use the existing shared squad order to
      // enter firing range. A stalled friendly front must not strand all archers.
      const targetSquad = rangedRemnants[squad.team]
        ? bySquad.get(squad.order?.targetSquad ?? -1)
        : undefined;
      const enemy =
        screen?.enemy ??
        targetSquad?.living.reduce((best, u) =>
          Math.hypot(u.x - p.x, u.y - p.y) <
          Math.hypot(best.x - p.x, best.y - p.y)
            ? u
            : best,
        );
      if (!enemy) continue;
      const direction = squad.team === 0 ? 1 : -1;
      const reach =
        Math.min(
          ...living.map(
            (u) =>
              rangedRanges(u, terrain.attackRange(u) / u.stats.range)
                .preferredRange,
          ),
        ) - B.steeringClearance;
      const depth = Math.max(...living.map((u) => u.slotY * direction));
      const halfRow = Math.max(...living.map((u) => Math.abs(u.slotX)));
      const lane = Math.max(0, reach - depth - halfRow);
      const desiredX = Math.max(
        enemy.x - lane,
        Math.min(enemy.x + lane, squad.x),
      );
      const halfWidth =
        Math.max(
          (terrain.world.width * formations[squad.formation].widthRatio) / 2,
          halfWidths[squad.team],
        ) - halfRow;
      const centerX = anchors?.[squad.team].x ?? terrain.world.width / 2;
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
      if (!screen && Math.abs(enemy.x - x) + halfRow >= reach) continue;
      // Account for the entire squad's depth and diagonal distance, not just its leading archer.
      const shootingY = Math.min(
        ...living.map((u) => {
          const dx = x + u.slotX - enemy.x;
          const distanceY = Math.sqrt(Math.max(0, reach * reach - dx * dx));
          return enemy.y * direction + distanceY - u.slotY * direction;
        }),
      );
      const guardedY = screen
        ? screen.guard.y * direction + B.archerRetreatDistance
        : -Infinity;
      const closing = living.some((u) => {
        const target = store.get(u.target);
        return (
          !target ||
          target.hp <= 0 ||
          Math.hypot(target.x - u.x, target.y - u.y) >
            terrain.attackRange(u) + target.stats.radius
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

  return { rangedSupportPositions };
}
