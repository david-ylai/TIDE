import { expect, it } from "vitest";
import { TrialFeedback } from "../src/idlearmy/sandbox/trial-feedback";
import { ScenarioBattle } from "../src/idlearmy/battle/scenario-battle";
import { sandboxScenario } from "../src/idlearmy/data/sandbox";

it("consumes multi-tick facts once, clears on disabling and isolates redeployment", () => {
  const session = new ScenarioBattle(sandboxScenario("c39:M1R:latest"));
  const feedback = new TrialFeedback(), b = session.battle;
  for (let tick=0;tick<120;tick++) session.advance();
  const before = session.summary();
  const page = b.view.readEvents!(undefined,4096);
  feedback.consume(page);
  expect(feedback.count).toBeGreaterThan(0);
  expect(feedback.count).toBeLessThanOrEqual(192);
  const count = feedback.count;
  feedback.consume(page);
  expect(feedback.count).toBe(count);
  expect(session.summary()).toEqual(before);
  feedback.setEnabled(false);
  expect(feedback.count).toBe(0);
  feedback.consume(b.view.readEvents!(page.cursor,4096));
  expect(feedback.count).toBe(0);
  const next = new ScenarioBattle(sandboxScenario("bridge:B1"));
  feedback.setEnabled(true);
  feedback.consume(next.battle.view.readEvents!(undefined,4096));
  expect(feedback.count).toBe(0);
  session.dispose();next.dispose();
});
