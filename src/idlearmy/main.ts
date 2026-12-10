import "./sandbox/sandbox.css";
import { SandboxGameController } from "./sandbox/game-controller";
import type { CreateSandboxRenderer } from "./sandbox/renderer-port";
import type { BattleScenario } from "./battle/scenario";

const mounted = new WeakMap<HTMLElement, SandboxGameController>();

export function mountSandbox(root: HTMLElement, createRenderer: CreateSandboxRenderer, scenario?: BattleScenario): () => void {
  mounted.get(root)?.dispose();
  const controller = new SandboxGameController(root, createRenderer, scenario);
  mounted.set(root, controller);
  return () => {
    controller.dispose();
    if (mounted.get(root) === controller) mounted.delete(root);
  };
}
