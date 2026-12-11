import "./sandbox/sandbox.css";
import { SandboxGameController } from "./sandbox/game-controller";
import type { CreateSandboxRenderer } from "./sandbox/renderer-port";
import type { BattleScenario } from "./battle/scenario";
import { sandboxScenarios, sandboxScenario, type SandboxScenario } from "./data/sandbox";

const mounted = new WeakMap<HTMLElement, SandboxGameController>();

export function mountSandbox(root: HTMLElement, createRenderer: CreateSandboxRenderer, scenario?: BattleScenario, preset?: string): () => void {
  mounted.get(root)?.dispose();
  const key = preset && Object.hasOwn(sandboxScenarios, preset) ? preset as SandboxScenario : "contact";
  const controller = new SandboxGameController(root, createRenderer, scenario ?? sandboxScenario(key), key);
  mounted.set(root, controller);
  return () => {
    controller.dispose();
    if (mounted.get(root) === controller) mounted.delete(root);
  };
}
