export const battleSpeeds = [1, 2, 4] as const;

export class FixedStepClock {
  speed: (typeof battleSpeeds)[number] = 1;
  private accumulator = 0;
  private elapsed = 0;
  private discarded = 0;
  private ticks = 0;

  constructor(private readonly hz: number) {
    if (!Number.isFinite(hz) || hz <= 0) throw new RangeError("Invalid clock frequency");
  }

  get diagnostics() {
    return {
      elapsedSeconds: this.elapsed,
      droppedSimulationSeconds: this.discarded,
      backlogSeconds: Math.max(0, this.accumulator),
      actualSpeed: this.elapsed ? this.ticks / this.hz / this.elapsed : 0,
      requestedSpeed: this.speed,
    };
  }

  cycleSpeed(): void {
    this.speed = battleSpeeds[(battleSpeeds.indexOf(this.speed) + 1) % battleSpeeds.length];
  }

  reset(resetSpeed = false): void {
    this.accumulator = 0;
    if (resetSpeed) {
      this.speed = 1;
      this.elapsed = this.discarded = this.ticks = 0;
    }
  }

  advance(elapsed: number, step: () => boolean | void): number {
    // Bound catch-up on slow devices without changing the fixed simulation step.
    if (!Number.isFinite(elapsed)) throw new RangeError("Invalid frame time");
    const actual = Math.max(0, elapsed);
    this.elapsed += actual;
    const offered = this.accumulator + actual * this.speed;
    this.accumulator = Math.min(0.5, this.accumulator + Math.min(0.25, actual) * this.speed);
    this.discarded += Math.max(0, offered - this.accumulator);
    let ticks = 0;
    const dt = 1 / this.hz;
    while (this.accumulator + 1e-9 >= dt && ticks < 8) {
      this.accumulator -= dt;
      ticks++;
      this.ticks++;
      if (step() === false) {
        this.reset();
        break;
      }
    }
    return ticks;
  }
}
