export const battleSpeeds = [1, 2, 4] as const;

export class FixedStepClock {
  speed: (typeof battleSpeeds)[number] = 1;
  private accumulator = 0;

  constructor(private readonly hz: number) {}

  cycleSpeed(): void {
    this.speed = battleSpeeds[(battleSpeeds.indexOf(this.speed) + 1) % battleSpeeds.length];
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
    const dt = 1 / this.hz;
    while (this.accumulator + 1e-9 >= dt && ticks < 8) {
      this.accumulator -= dt;
      ticks++;
      if (step() === false) {
        this.reset();
        break;
      }
    }
    return ticks;
  }
}
