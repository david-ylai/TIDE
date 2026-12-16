import "./sandbox/sandbox.css";
import { mountArmy, type TrialIcon } from "./trial/screen";
import { SandboxGameController } from "./sandbox/game-controller";
import type { CreateSandboxRenderer } from "./sandbox/renderer-port";
import type { BattleScenario } from "./battle/scenario";
import { sandboxScenarios, sandboxScenario, type SandboxScenario } from "./data/sandbox";
import { armsReviewPreset, initialManualReview, meleeReviewPreset, reviewPreset } from "./data/manual-review";

const mounted = new WeakMap<HTMLElement, {dispose():void}>();

export function mountSandbox(root: HTMLElement, createRenderer: CreateSandboxRenderer, scenario?: BattleScenario, preset?: string,
  manual = false, icon?:TrialIcon): () => void {
  mounted.get(root)?.dispose();
  if(manual && icon && !scenario && !preset && !new URLSearchParams(location.search).has("review")){
    const screen=mountArmy(root,createRenderer,icon);
    mounted.set(root,screen);
    return ()=>{if(mounted.get(root)===screen){screen.dispose();mounted.delete(root)}};
  }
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
