import { expeditionBalance as B } from "../data/balance";

export const battleSpeeds = [1, 2, 4] as const;
export class BattleClock {
  speed: (typeof battleSpeeds)[number] = 1;
  private accumulator = 0;
  cycleSpeed(): void {
    this.speed =
      battleSpeeds[
        (battleSpeeds.indexOf(this.speed) + 1) % battleSpeeds.length
      ];
  }
  reset(resetSpeed = false): void {
    this.accumulator = 0;
    if (resetSpeed) this.speed = 1;
  }
  advance(elapsed: number, step: () => boolean | void): number {
    // Bound catch-up on slow devices without changing the fixed simulation step.
    this.accumulator = Math.min(
      0.5,
      this.accumulator + Math.max(0, Math.min(0.25, elapsed)) * this.speed,
    );
    let ticks = 0;
    while (this.accumulator + 1e-9 >= 1 / B.hz && ticks < 8) {
      this.accumulator -= 1 / B.hz;
      ticks++;
      if (step() === false) {
        this.reset();
        break;
      }
    }
    return ticks;
  }
}
