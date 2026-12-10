const layers = ["targeting", "formationTactics", "pathPlanning"] as const;
export type DecisionLayer = (typeof layers)[number];
export type DecisionIntervals = Readonly<Partial<Record<DecisionLayer, number>>>;
type DecisionObserver = (layer: DecisionLayer, tick: number) => void;

/** Regular decision windows in simulation ticks; invalid decisions can bypass them. */
export class DecisionSchedule {
  private readonly intervals: DecisionIntervals;
  private tick = 1;
  private observe?: DecisionObserver;

  constructor(intervals: DecisionIntervals) {
    this.intervals = { ...intervals };
    for (const layer of layers) {
      const ticks = this.intervals[layer] ?? 1;
      if (!Number.isSafeInteger(ticks) || ticks < 1)
        throw new Error(`Invalid decision interval: ${layer}`);
    }
  }

  startTick(tick: number, observe?: DecisionObserver): void {
    this.tick = tick;
    this.observe = observe;
  }

  throttled(layer: DecisionLayer): boolean {
    return (this.intervals[layer] ?? 1) > 1;
  }

  due(layer: DecisionLayer): boolean {
    return (this.tick - 1) % (this.intervals[layer] ?? 1) === 0;
  }

  record(layer: DecisionLayer): void {
    this.observe?.(layer, this.tick);
  }
}
