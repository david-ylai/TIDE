import "./sandbox/sandbox.css";
import { SandboxGameController } from "./sandbox/game-controller";
import type { CreateSandboxRenderer } from "./sandbox/renderer-port";
import type { BattleScenario } from "./battle/scenario";

export function mountSandbox(root: HTMLElement, createRenderer: CreateSandboxRenderer, scenario?: BattleScenario): void {
  new SandboxGameController(root, createRenderer, scenario);
}
