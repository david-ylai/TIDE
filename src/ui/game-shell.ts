import type { Phase } from "../app/game-types";

export interface GameShellOptions {
  phase: Phase;
  content: string;
  notice?: string | null;
  debug?: string;
}

export function renderGameShell({ phase, content, notice, debug = "" }: GameShellOptions): string {
  return `
    <div class="game-shell phase-${phase.toLowerCase()}" data-screen="${phase}">
      <canvas id="battleCanvas" width="1200" height="800" aria-label="潮境前線戰場"></canvas>
      <div class="arena-vignette" aria-hidden="true"></div>
      <div class="game-ui-layer">${content}</div>
      ${notice ? `<div class="toast-notice" role="status">${notice}</div>` : ""}
      ${debug}
    </div>
  `;
}
