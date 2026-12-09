import { expeditionBalance as B } from "../data/balance";
import type { BattleResult } from "../model";
import type { SoldierStore } from "./soldier-store";

export function battleResult(
  store: SoldierStore,
  time: number,
): BattleResult | null {
  const reason =
    store.alive[0] === 0
      ? "wipe"
      : store.alive[1] === 0
        ? "victory"
        : time >= B.maxSeconds
          ? "timeout"
          : null;
  return reason
    ? {
        victory: reason === "victory",
        reason,
        deadRosterIds: store.deadRosterIds(),
        kills: store.dead[1],
        casualties:
          store.dead[0] -
          store.units.filter((u) => u.team === 0 && u.leader && u.hp <= 0)
            .length,
        seconds: time,
      }
    : null;
}
