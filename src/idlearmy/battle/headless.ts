import type { GameplayEvent } from "../../battle-core/events";
import type { ArmyBattle } from "./army-battle";
import { ScenarioBattle } from "./scenario-battle";

export function runHeadless(input: unknown, options: {
  readonly maxTicks?: number;
  readonly onTick?: (battle: ArmyBattle) => void;
  readonly onEvent?: (event: GameplayEvent) => void;
} = {}) {
  const session = new ScenarioBattle(input);
  const { battle } = session;
  const maxTicks = options.maxTicks ?? battle.hz * battle.configuration.limits.battleSeconds;
  if (!Number.isSafeInteger(maxTicks) || maxTicks < 0) throw new Error("Invalid maxTicks");
  if (options.onEvent) battle.events.subscribe(options.onEvent);
  options.onTick?.(battle);
  while (!battle.result && battle.tick < maxTicks) {
    session.advance();
    options.onTick?.(battle);
  }
  return session.summary();
}
