import type { BattleView } from "../../battle-core/domain";

export interface SandboxRenderer {
  draw(view: BattleView): void;
  resetCamera(): void;
  readonly drawnSoldiers: number;
}

export type CreateSandboxRenderer = (canvas: HTMLCanvasElement) => SandboxRenderer;
