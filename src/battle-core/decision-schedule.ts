const layers = ["targeting", "formationTactics", "pathPlanning"] as const;
export type DecisionLayer = (typeof layers)[number];
export type DecisionIntervals = Readonly<Partial<Record<DecisionLayer, number>>>;
type DecisionObserver = (layer: DecisionLayer, tick: number) => void;

export function validateDecisionIntervals(intervals: DecisionIntervals): void {
  for (const [layer, ticks] of Object.entries(intervals)) {
    if (!layers.some(known => known === layer) || !Number.isSafeInteger(ticks) || ticks < 1)
      throw new Error(`Invalid decision interval: ${layer}`);
  }
}

/** Regular decision windows in simulation ticks; invalid decisions can bypass them. */
export class DecisionSchedule {
  private readonly intervals: DecisionIntervals;
  private tick = 1;
  private observe?: DecisionObserver;

  constructor(intervals: DecisionIntervals) {
    validateDecisionIntervals(intervals);
    this.intervals = { ...intervals };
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
