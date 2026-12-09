import "./ui/game.css";
import { GameController } from "./app/game-controller";
import type { StoragePort } from "./platform/storage";
import "./ui/trials.css";
import "./ui/regiments.css";
import "./ui/preparation.css";
import "./ui/immersive.css";
import "./ui/decision.css";
import {
  DecisionCampaign,
  isolatedDecisionStorage,
} from "./trials/decision-campaign";
import { decisionTrialRules } from "./data/decision-trials";
import { GameController as TrialGameController } from "./trials/game-controller";
import { parseTrialOptions } from "./trials/setup";

const root = document.querySelector<HTMLElement>("#app")!;
try {
  const storage: StoragePort = {
    getItem: (key) => window.localStorage.getItem(key),
    setItem: (key, value) => window.localStorage.setItem(key, value),
  };
  const lab = import.meta.env.DEV
    ? Number(new URLSearchParams(location.search).get("lab")) || 0
    : 0;
  const trial = parseTrialOptions(new URLSearchParams(location.search));
  const decision =
    trial &&
    (new URLSearchParams(location.search).get("trial") === "campaign" ||
      trial.showcase);
  const seed = new URLSearchParams(location.search).has("seed")
    ? (trial?.seed ?? decisionTrialRules.defaultSeed)
    : decisionTrialRules.defaultSeed;
  const isolated = decision ? isolatedDecisionStorage(storage, seed) : storage;
  const controller = decision
    ? new GameController(
        root,
        isolated,
        0,
        new DecisionCampaign(isolated, seed, trial!.hero),
      )
    : trial
      ? new TrialGameController(root, trial)
      : new GameController(root, storage, lab);
  Object.defineProperty(window, "tidefrontDiagnostics", {
    configurable: true,
    get: () => controller.diagnostics,
  });
  controller.start();
} catch (error) {
  console.error(error);
  root.innerHTML =
    '<main class="tf-fatal"><h1>無法啟動戰場</h1><p>請重新整理。原有存檔未被刪除。</p><a href="?version=2">返回 V2</a></main>';
}
