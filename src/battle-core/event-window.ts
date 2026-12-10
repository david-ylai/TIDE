import type { GameplayEvent } from "./events";

export interface BattleEventCursor {
  readonly sessionId: string;
  readonly sequence: number;
}

export interface BattleEventPage {
  readonly cursor: BattleEventCursor;
  readonly events: readonly GameplayEvent[];
  readonly dropped: number;
  readonly pending: number;
  readonly sessionChanged: boolean;
}

/** Bounded presentation catch-up; authoritative observers still see every fact. */
export class BattleEventWindow {
  private readonly ring: (GameplayEvent | undefined)[];
  private latest = 0;

  constructor(private readonly sessionId: string, private readonly capacity = 4096) {
    this.ring = new Array<GameplayEvent | undefined>(capacity);
  }

  push(event: GameplayEvent): void {
    this.latest = event.sequence;
    this.ring[(this.latest - 1) % this.capacity] = event;
  }

  read(cursor?: BattleEventCursor, limit = 1024): BattleEventPage {
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > this.capacity)
      throw new RangeError("Invalid battle event page size");
    const sessionChanged = cursor !== undefined && cursor.sessionId !== this.sessionId;
    const previous = !cursor || sessionChanged ? 0 : cursor.sequence;
    if (!Number.isSafeInteger(previous) || previous < 0 || previous > this.latest)
      throw new RangeError("Invalid battle event cursor");
    const earliest = Math.max(1, this.latest - this.capacity + 1);
    const start = Math.max(earliest, previous + 1);
    const end = Math.min(this.latest, start + limit - 1);
    const events: GameplayEvent[] = [];
    for (let seq = start; seq <= end; seq++)
      events.push(this.ring[(seq - 1) % this.capacity]!);
    return Object.freeze({
      cursor: Object.freeze({ sessionId: this.sessionId, sequence: end }),
      events: Object.freeze(events),
      dropped: start - previous - 1,
      pending: this.latest - end,
      sessionChanged,
    });
  }
}
