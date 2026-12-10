import "./sandbox/sandbox.css";
import { SandboxGameController } from "./sandbox/game-controller";
import type { CreateSandboxRenderer } from "./sandbox/renderer-port";

export function mountSandbox(root: HTMLElement, createRenderer: CreateSandboxRenderer): void {
  new SandboxGameController(root, createRenderer);
}
