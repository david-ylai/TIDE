export class PerformanceMonitor {
  fps = 0;
  averageFps = 0;
  minFps = Number.POSITIVE_INFINITY;
  private frames = 0;
  private totalFps = 0;
  private last = performance.now();
  private renderSamples: number[] = [];
  renderMs = 0;

  frame(): void {
    const now = performance.now();
    const delta = Math.max(1, now - this.last);
    this.last = now;
    this.fps = 1000 / delta;
    this.frames += 1;
    this.totalFps += this.fps;
    this.averageFps = this.totalFps / this.frames;
    this.minFps = Math.min(this.minFps, this.fps);
  }

  rendered(durationMs: number): void {
    this.renderSamples.push(durationMs);
    if (this.renderSamples.length > 90) this.renderSamples.shift();
    this.renderMs = this.renderSamples.reduce((sum, value) => sum + value, 0) / this.renderSamples.length;
  }

  reset(): void {
    this.fps = 0;
    this.averageFps = 0;
    this.minFps = Number.POSITIVE_INFINITY;
    this.frames = 0;
    this.totalFps = 0;
    this.last = performance.now();
    this.renderSamples = [];
    this.renderMs = 0;
  }
}
