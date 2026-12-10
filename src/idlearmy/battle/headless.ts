import type { GameplayEvent } from "../../battle-core/events";
import type { ArmyBattle } from "./army-battle";
import { ScenarioBattle } from "./scenario-battle";

export function runHeadless(input: unknown, options: {
  readonly maxTicks?: number;
  readonly onTick?: (battle: ArmyBattle) => void;
  readonly onEvent?: (event: GameplayEvent) => void;
  readonly applyCommandsAtFinalTick?: boolean;
} = {}) {
  const session = new ScenarioBattle(input);
  const { battle } = session;
  const maxTicks = options.maxTicks ?? battle.hz * battle.configuration.limits.battleSeconds;
  const unsubscribe = options.onEvent ? battle.events.subscribe(options.onEvent) : undefined;
  try {
    if (!Number.isSafeInteger(maxTicks) || maxTicks < 0) throw new Error("Invalid maxTicks");
    options.onTick?.(battle);
    while (battle.acceptsCommands && battle.tick < maxTicks) {
      session.advance();
      options.onTick?.(battle);
    }
    if (battle.acceptsCommands && options.applyCommandsAtFinalTick && session.applyCurrentCommands() > 0)
      options.onTick?.(battle);
    if (options.onEvent && battle.events.diagnostics.failures)
      throw new Error(`Headless event consumer failed: ${battle.events.diagnostics.lastFailure}`);
    return session.summary();
  } finally {
    unsubscribe?.();
    session.dispose();
  }
}
