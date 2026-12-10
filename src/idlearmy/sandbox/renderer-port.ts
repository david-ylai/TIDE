import type { BattleView } from "../../battle-core/domain";
import type { BattleEventPage } from "../../battle-core/event-window";

export interface SandboxRenderer {
  draw(view: BattleView): void;
  resetCamera(): void;
  consumeEvents?(page: BattleEventPage): void;
  dispose?(): void;
  readonly drawnSoldiers: number;
}

export type CreateSandboxRenderer = (canvas: HTMLCanvasElement) => SandboxRenderer;
