import type { PresentationEvent } from "./domain";

// Owned by the UI session, not by a rebuilt DOM or renderer. Active drawings are not deduplicated.
export class PresentationCursor {
  private sessionId = "";
  private sequence = 0;
  consume(
    sessionId: string,
    events: readonly PresentationEvent[],
  ): readonly PresentationEvent[] {
    if (sessionId !== this.sessionId) {
      this.sessionId = sessionId;
      this.sequence = 0;
    }
    const fresh = events.filter(
      (event) =>
        event.sessionId === sessionId && event.sequence > this.sequence,
    );
    for (const event of fresh)
      this.sequence = Math.max(this.sequence, event.sequence);
    return fresh;
  }
}
