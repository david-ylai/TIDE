import { DecisionCampaign } from "../../src/expedition/trials/decision-campaign";
import { BattleEngine } from "../../src/expedition/battle/engine";
import {
  newProgress,
  beginBattle,
  settleBattle,
  nextStage,
} from "../../src/expedition/campaign/progress";
import {
  buyRegiment,
  addRegimentMembers,
  moveRegiment,
} from "../../src/expedition/campaign/regiments";
import { selectRunUpgrade } from "../../src/expedition/campaign/rewards";
import { enterRoute } from "../../src/expedition/campaign/routes";
import { skillOpportunity } from "../../src/expedition/trials/skill-opportunity";
import type { HeroKind } from "../../src/expedition/model";

export function decisionFixture(hero: HeroKind = "warrior", seed = 310031) {
  const values = new Map<string, string>();
  const storage = {
    getItem: (k: string) => values.get(k) ?? null,
    setItem: (k: string, v: string) => {
      values.set(k, v);
    },
  };
  const trial = new DecisionCampaign(storage, seed, hero),
    progress = newProgress();
  progress.run = trial.create(hero);
  trial.rememberPreparation(progress);
  return { trial, progress, storage, values };
}
export function buyPlan(
  s: ReturnType<typeof decisionFixture>,
  plan: "front" | "flank" | "pike",
) {
  const run = s.progress.run!;
  if (plan === "pike") {
    const g = run.regiments!.find((g) => g.kind === "spearman")!;
    for (let i = 0; i < 10 && addRegimentMembers(run, g.regimentId); i++) {
      /* production +5 action */
    }
    moveRegiment(run, g.regimentId, 4);
  } else {
    if (!buyRegiment(run, plan === "front" ? "infantry" : "cavalry"))
      return false;
    const g = run.regiments!.at(-1)!;
    for (let i = 0; i < 10 && addRegimentMembers(run, g.regimentId); i++) {
      /* production +5 action */
    }
    moveRegiment(run, g.regimentId, plan === "front" ? 4 : 6);
  }
  return true;
}
export function playDecision(
  s: ReturnType<typeof decisionFixture>,
  skill: "none" | "early" | "contact" = "none",
) {
  const run = s.progress.run!;
  s.trial.beforeBattle(s.progress);
  const engine = new BattleEngine(s.trial.setup(run));
  if (!beginBattle(run)) throw new Error("Cannot begin trial");
  s.trial.attach(engine);
  let contact = false,
    requested = false,
    status = "not-requested";
  engine.events.subscribe((e) => {
    if (
      e.type === "damage" &&
      e.observation &&
      !e.observation.source.hero &&
      e.observation.source.kind !== "archer"
    )
      contact = true;
  });
  for (let tick = 0; tick < 1200 && !engine.result; tick++) {
    if (
      !requested &&
      (skill === "early" ||
        (skill === "contact" &&
          contact &&
          skillOpportunity(engine).targets >= 3))
    ) {
      status = engine.requestSkill();
      requested = true;
    }
    engine.step();
    s.trial.sample();
  }
  if (!engine.result)
    throw new Error(
      `Trial unresolved at 60s: ${JSON.stringify({ stage: run.stage, alive: engine.store.alive })}`,
    );
  if (!settleBattle(s.progress, engine.result, s.trial.rewardPolicy))
    throw new Error("Trial settlement rejected");
  s.trial.afterBattle(s.progress);
  return { engine, status, report: s.trial.view(s.progress)!.report! };
}
export function advanceDecision(
  s: ReturnType<typeof decisionFixture>,
  card?: string,
  route = "1:west",
) {
  const run = s.progress.run!;
  if (!nextStage(run)) throw new Error("Cannot advance trial");
  const offer = run.pendingOffer!;
  if (
    !selectRunUpgrade(
      run,
      offer.offerId,
      card ?? offer.candidates[0],
      s.trial.rewardPolicy,
    )
  )
    throw new Error("Trial reward rejected");
  s.trial.afterReward(s.progress);
  if (run.phase === "map") {
    if (!s.trial.allowsRoute(run, route) || !enterRoute(run, route))
      throw new Error("Trial route rejected");
    s.trial.rememberPreparation(s.progress);
  }
}
