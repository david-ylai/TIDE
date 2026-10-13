import { feelRules as F } from "../data/feel-rules";

export class TraumaShake {
  trauma = 0;
  private time = 0;
  add(amount: number): void {
    this.trauma = Math.min(
      1,
      this.trauma + Math.max(0, Number.isFinite(amount) ? amount : 0),
    );
  }
  reset(): void {
    this.trauma = 0;
    this.time = 0;
  }
  update(
    elapsed: number,
    paused = false,
    enabled = true,
  ): { x: number; y: number } {
    if (!enabled) {
      this.trauma = 0;
      return { x: 0, y: 0 };
    }
    if (!paused) {
      const dt = Math.max(0, Math.min(0.1, elapsed));
      this.time += dt;
      this.trauma = Math.max(0, this.trauma - dt * F.traumaDecay);
    }
    if (this.trauma === 0) return { x: 0, y: 0 };
    const size = F.shakeMaxPixels * this.trauma * this.trauma;
    return {
      x: Math.sin(this.time * 101 + 0.3) * size,
      y: Math.cos(this.time * 83) * size,
    };
  }
}
