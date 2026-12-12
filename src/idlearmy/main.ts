import "./sandbox/sandbox.css";
import { SandboxGameController } from "./sandbox/game-controller";
import type { CreateSandboxRenderer } from "./sandbox/renderer-port";
import type { BattleScenario } from "./battle/scenario";
import { sandboxScenarios, sandboxScenario, type SandboxScenario } from "./data/sandbox";
import { armsReviewPreset, initialManualReview, meleeReviewPreset, reviewPreset } from "./data/manual-review";

const mounted = new WeakMap<HTMLElement, SandboxGameController>();

export function mountSandbox(root: HTMLElement, createRenderer: CreateSandboxRenderer, scenario?: BattleScenario, preset?: string,
  manual = false): () => void {
  mounted.get(root)?.dispose();
  const review = manual ? initialManualReview(preset) : undefined;
  const key = review ? review.mode === "arms" ? armsReviewPreset(review.scene.id, review.version) :
    review.mode === "melee" ? meleeReviewPreset(review.scene.id, review.version) : reviewPreset(review.scene.id, review.version) :
    preset && Object.hasOwn(sandboxScenarios, preset) ? preset as SandboxScenario : "contact";
  const controller = new SandboxGameController(root, createRenderer, scenario ?? sandboxScenario(key), key, review);
  mounted.set(root, controller);
  return () => {
    controller.dispose();
    if (mounted.get(root) === controller) mounted.delete(root);
  };
}
