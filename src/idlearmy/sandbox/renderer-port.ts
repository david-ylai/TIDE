import type { BattleView } from "../../battle-core/domain";
import type { BattleEventPage } from "../../battle-core/event-window";
import type { FrontlineOverlay } from "./frontline-overlay";

export interface SandboxRenderer {
  drawFigure?(ctx:CanvasRenderingContext2D,unit:BattleView["store"]["units"][number],time:number):void;
  draw(view: BattleView, overlay?: FrontlineOverlay, attackTickSeconds?: number): void;
  resetCamera(): void;
  zoomCamera?(factor:number):void;
  panCamera?(dx:number,dy:number):void;
  consumeEvents?(page: BattleEventPage): void;
  dispose?(): void;
  readonly drawnSoldiers: number;
  readonly renderMs?: number;
}

export type CreateSandboxRenderer = (canvas: HTMLCanvasElement) => SandboxRenderer;
