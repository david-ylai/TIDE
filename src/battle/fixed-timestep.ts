export class FixedTimestep {
  private accumulator = 0;

  constructor(private readonly stepSeconds: number) {}

  consume(deltaSeconds: number, speed: 1 | 2 | 4, step: () => void): number {
    this.accumulator += Math.min(deltaSeconds, 0.25) * speed;
    let steps = 0;
    while (this.accumulator >= this.stepSeconds) {
      step();
      this.accumulator -= this.stepSeconds;
      steps += 1;
      if (steps > 12) {
        this.accumulator = 0;
        break;
      }
    }
    return this.accumulator / this.stepSeconds;
  }

  reset(): void {
    this.accumulator = 0;
  }
}
