import { feelRules as F } from "../data/feel-rules";
import type { PresentationEvent } from "../model";

export class ParticlePool {
  readonly x = new Float32Array(F.particleCapacity);
  readonly y = new Float32Array(F.particleCapacity);
  readonly vx = new Float32Array(F.particleCapacity);
  readonly vy = new Float32Array(F.particleCapacity);
  readonly life = new Float32Array(F.particleCapacity);
  readonly total = new Float32Array(F.particleCapacity);
  readonly colors = new Uint8Array(F.particleCapacity);
  private readonly heads = new Int16Array(
    F.colors.length * F.particleAlphaSteps,
  );
  private readonly links = new Int16Array(F.particleCapacity);
  private next = 0;
  activeCount = 0;
  reset(): void {
    this.life.fill(0);
    this.activeCount = 0;
    this.next = 0;
  }
  burst(event: Readonly<PresentationEvent>): void {
    const kind = event.kind;
    const count =
      kind === "hit"
        ? F.hitParticles
        : kind === "block"
          ? F.blockParticles
          : kind === "death"
            ? F.deathParticles
            : kind === "charge"
              ? F.chargeParticles
              : kind === "brace"
                ? F.braceParticles
                : kind === "spell"
                  ? F.mageParticles
                  : kind === "slash" || kind === "skill"
                    ? F.warriorParticles
                    : 3;
    const spark = kind === "hit" || kind === "block" || kind === "brace";
    const color =
      kind === "hit"
        ? 0
        : kind === "block"
          ? 1
          : kind === "death"
            ? 2
            : kind === "spell"
              ? 5
              : 3;
    for (let n = 0; n < count; n++) {
      const i = this.next;
      this.next = (this.next + 1) % F.particleCapacity;
      if (this.life[i] <= 0) this.activeCount++;
      const angle = (n / count) * Math.PI * 2 + event.sequence * 0.73;
      const velocity = spark ? 22 + n * 4 : 14 + n * 2;
      this.x[i] = event.x;
      this.y[i] = event.y;
      this.vx[i] = Math.cos(angle) * velocity;
      this.vy[i] = Math.sin(angle) * velocity - (kind === "death" ? 20 : 0);
      this.life[i] = this.total[i] = spark ? F.sparkSeconds : F.dustSeconds;
      this.colors[i] = color;
    }
  }
  update(elapsed: number): void {
    if (!this.activeCount) return;
    const dt = Math.max(0, Math.min(0.1, elapsed));
    for (let i = 0; i < F.particleCapacity; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] = Math.max(0, this.life[i] - dt);
      if (this.life[i] <= 0) {
        this.activeCount--;
        continue;
      }
      this.x[i] += this.vx[i] * dt;
      this.y[i] += this.vy[i] * dt;
    }
  }
  draw(ctx: CanvasRenderingContext2D): void {
    if (!this.activeCount) return;
    this.heads.fill(-1);
    for (let i = 0; i < F.particleCapacity; i++) {
      if (this.life[i] <= 0) continue;
      const progress = 1 - this.life[i] / this.total[i];
      const color = this.colors[i];
      const shade = color === 0 && progress > 0.33 ? 1 : color;
      const opacity = Math.min(
        F.particleAlphaSteps - 1,
        Math.floor((this.life[i] / this.total[i]) * F.particleAlphaSteps),
      );
      const bucket = shade * F.particleAlphaSteps + opacity;
      this.links[i] = this.heads[bucket];
      this.heads[bucket] = i;
    }
    // Fixed linked buckets retain every particle, batching only color/alpha state changes.
    for (let bucket = 0; bucket < this.heads.length; bucket++) {
      if (this.heads[bucket] < 0) continue;
      ctx.fillStyle = F.colors[Math.floor(bucket / F.particleAlphaSteps)];
      ctx.globalAlpha =
        ((bucket % F.particleAlphaSteps) + 1) / F.particleAlphaSteps;
      for (let i = this.heads[bucket]; i >= 0; i = this.links[i]) {
        const progress = 1 - this.life[i] / this.total[i],
          color = this.colors[i];
        const size = color === 0 || color === 1 ? (progress < 0.66 ? 3 : 2) : 2;
        ctx.fillRect(Math.round(this.x[i]), Math.round(this.y[i]), size, size);
      }
    }
    ctx.globalAlpha = 1;
  }
}
