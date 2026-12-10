import type { Soldier, Squad } from "./domain";
import type { SoldierStore } from "./soldier-store";
import type { SquadPosition } from "./squad-tactics";
import type { BattleRules } from "./rules";

export function createFormationSlots(
  rules: BattleRules,
) {
  const { balance: B, formations, ai: A } = rules;

  /** Reserve whole squads once per formation refresh; movement and collision still resolve every body. */
  function planFrontlineReserves(
    positions: readonly SquadPosition[],
    store: SoldierStore,
    includeCavalry = false,
  ): void {
    for (const team of [0, 1] as const) {
      const direction = team === 0 ? 1 : -1;
      const main = positions.filter(
        (p) =>
          p.squad.team === team &&
          p.squad.kind !== "archer" &&
          (p.squad.kind !== "cavalry" || includeCavalry),
      );
      if (!main.length) continue;
      const first = Math.min(...main.map((p) => p.squad.home!.y * direction));
      for (const front of main) {
        const home = front.squad.home!;
        if (
          home.y * direction > first + B.slotSpacing ||
          front.living.length >
            front.squad.members.length * (1 - A.reserveLossFraction)
        )
          continue;
        const y =
          home.y * direction +
          Math.max(...front.living.map((u) => u.slotY * direction)) +
          B.slotSpacing;
        const inLane = (p: SquadPosition) =>
          p.squad.id !== front.squad.id &&
          (!front.squad.regimentId ||
            p.squad.regimentId === front.squad.regimentId) &&
          p.squad.kind === front.squad.kind &&
          Math.abs(p.squad.home!.x - home.x) <= A.reserveLaneWidth;
        if (
          main.some(
            (p) =>
              inLane(p) &&
              (p.squad.pendingHome ?? p.squad.home!).y * direction >
                home.y * direction &&
              (p.squad.pendingHome ?? p.squad.home!).y * direction <=
                y + B.slotArrival,
          )
        )
          continue;
        let reserve: SquadPosition | undefined,
          cost = Infinity;
        for (const p of main) {
          if (
            !inLane(p) ||
            p.squad.pendingHome ||
            p.squad.home!.y * direction <= y + B.slotSpacing ||
            p.living.some((u) => isEngaged(u, store))
          )
            continue;
          const d =
            Math.abs(p.squad.home!.y - home.y) +
            Math.abs(p.squad.home!.x - home.x);
          if (
            d < cost ||
            (d === cost && p.squad.id < (reserve?.squad.id ?? Infinity))
          ) {
            reserve = p;
            cost = d;
          }
        }
        if (reserve)
          reserve.squad.pendingHome = {
            x: reserve.squad.home!.x,
            y: y * direction,
          };
      }
    }
  }

  function isEngaged(unit: Soldier, store: SoldierStore): boolean {
    if (unit.attackAt >= 0) return true;
    const enemy = store.get(unit.target);
    return (
      !!enemy &&
      enemy.hp > 0 &&
      Math.hypot(enemy.x - unit.x, enemy.y - unit.y) <=
        unit.stats.range + enemy.stats.radius + B.steeringClearance
    );
  }

  /** Vacancies move backward; surviving front ranks never get re-centered every refresh. */
  function assignSlots(squad: Squad, store: SoldierStore): void {
    const living = squad.members
      .map((id) => store.require(id))
      .filter((u) => u.hp > 0);
    const definition = formations[squad.formation];
    const direction = squad.team === 0 ? 1 : -1;
    if (!squad.slots) {
      squad.slots =
        squad.deploymentSlots?.map((p) => ({ ...p })) ??
        squad.members.map((_, i) => {
          const rowCount = Math.min(
            definition.columns,
            squad.members.length -
              Math.floor(i / definition.columns) * definition.columns,
          );
          return {
            x:
              ((i % definition.columns) - (rowCount - 1) / 2) *
              definition.columnSpacing,
            y:
              Math.floor(i / definition.columns) *
              definition.rowSpacing *
              direction,
          };
        });
      living.forEach((unit, i) => {
        unit.slotIndex = i;
      });
    }
    const slots = squad.slots;
    const occupied = new Set(living.map((u) => u.slotIndex!));
    for (let i = 0; i < slots.length; i++) {
      if (occupied.has(i)) continue;
      const vacancy = slots[i];
      const candidates = living.filter(
        (u) =>
          slots[u.slotIndex!].y * direction > vacancy.y * direction &&
          !isEngaged(u, store),
      );
      let replacement: Soldier | undefined;
      let best = Infinity;
      for (const unit of candidates) {
        const cost = Math.hypot(
          unit.x - squad.x - vacancy.x,
          unit.y - squad.y - vacancy.y,
        );
        if (cost < best || (cost === best && unit.id < replacement!.id)) {
          best = cost;
          replacement = unit;
        }
      }
      if (!replacement) continue;
      occupied.delete(replacement.slotIndex!);
      replacement.slotIndex = i;
      occupied.add(i);
    }
    // An isolated survivor can center only after disengaging, not while holding the front.
    if (living.length === 1 && !isEngaged(living[0], store)) {
      living[0].slotIndex = 0;
      slots[0] = { x: 0, y: 0 };
    }
    for (const unit of living) {
      const slot = slots[unit.slotIndex!];
      unit.slotX = slot.x;
      unit.slotY = slot.y;
    }
  }

  return { planFrontlineReserves, isEngaged, assignSlots };
}
