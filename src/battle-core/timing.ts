import type { BattleRules } from "./rules";

let sessionSequence = 0;
export const createBattleSessionId = () => `battle-${++sessionSequence}`;

export interface TimedBattleEffect {
  readonly effectId: string;
  readonly sessionId: string;
  readonly sourceId: number | null;
  readonly targetId: number;
  readonly type: "buff" | "control";
  readonly startsAtTick: number;
  readonly expiresAtTick: number;
}

export function createTiming(
  rules: BattleRules,
) {
  const { balance: B } = rules;

  const tickAtTime = (time: number) => Math.round(time * B.hz);

  // Preserve the original accumulated-time comparison at deadline boundaries.
  function dueTick(deadline: number, time: number): number {
    if (
      !Number.isFinite(deadline) ||
      !Number.isFinite(time) ||
      deadline < 0 ||
      time < 0 ||
      deadline - time > B.maxSeconds
    )
      throw new Error("Invalid battle deadline");
    let tick = tickAtTime(time);
    while (time < deadline) {
      time += 1 / B.hz;
      tick++;
    }
    return tick;
  }
  function isEffectActive(
    effect: TimedBattleEffect,
    sessionId: string,
    tick: number,
  ): boolean {
    return (
      Number.isSafeInteger(tick) &&
      tick >= 0 &&
      Number.isSafeInteger(effect.startsAtTick) &&
      effect.startsAtTick >= 0 &&
      Number.isSafeInteger(effect.expiresAtTick) &&
      effect.expiresAtTick > effect.startsAtTick &&
      effect.sessionId === sessionId &&
      tick >= effect.startsAtTick &&
      tick < effect.expiresAtTick
    );
  }

  return { createBattleSessionId, tickAtTime, dueTick, isEffectActive };
}
