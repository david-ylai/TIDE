import { describe, expect, it } from "vitest";
import { BattleClock } from "../src/expedition/app/battle-clock";

describe("V3 fixed-step battle speeds", () => {
  it("cycles 1x, 2x, 4x, 1x", () => {
    const clock = new BattleClock();
    for (const expected of [2, 4, 1]) {
      clock.cycleSpeed();
      expect(clock.speed).toBe(expected);
    }
  });
  it.each([1, 2, 4] as const)(
    "executes exactly %sx ticks without changing delta",
    (speed) => {
      const clock = new BattleClock();
      clock.speed = speed;
      let ticks = 0;
      for (let i = 0; i < 120; i++)
        clock.advance(1 / 60, () => {
          ticks++;
        });
      expect(ticks).toBe(40 * speed);
    },
  );
  it("clears pause backlog, bounds stalls and stops immediately on a result", () => {
    const clock = new BattleClock();
    clock.speed = 4;
    expect(clock.advance(50, () => undefined)).toBeLessThanOrEqual(8);
    clock.reset();
    expect(clock.advance(0, () => undefined)).toBe(0);
    expect(clock.advance(0.1, () => false)).toBe(1);
    expect(clock.advance(0, () => undefined)).toBe(0);
    clock.reset(true);
    expect(clock.speed).toBe(1);
  });
});
