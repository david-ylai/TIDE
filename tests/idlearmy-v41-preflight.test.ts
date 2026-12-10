import { describe, expect, it, vi } from "vitest";
import { compareReplayProgram } from "../src/idlearmy/battle/reproduction";
import { ScenarioBattle } from "../src/idlearmy/battle/scenario-battle";
import { sandboxScenario } from "../src/idlearmy/data/sandbox";
import { snapshot } from "./fixtures/idlearmy-contact";

describe("V4.1 preflight safeguards", () => {
  it("records the failed step and blocks all subsequent command entrances without consuming inputs", () => {
    const scenario = sandboxScenario("seedProbe");
    const session = new ScenarioBattle(scenario);
    const { battle } = session;
    vi.spyOn(battle.index, "rebuild").mockImplementationOnce(() => { throw new Error("diagnostic fatal failure"); });
    expect(() => session.advance()).toThrow("diagnostic fatal failure");
    expect(battle.fault).toEqual({ tick: 1, message: "diagnostic fatal failure" });
    expect(Object.isFrozen(battle.fault)).toBe(true);
    const before = snapshot(battle);
    const commands = session.replayRecord().attempts;
    expect(session.advance()).toBe(false);
    expect(session.applyCurrentCommands()).toBe(0);
    expect(session.dispatch({ type: "officerDown", armyId: "blue", formationId: "line" })).toBe(false);
    expect(session.dispatch({ type: "skill", armyId: "blue", skillId: "probe" })).toBe(false);
    expect(battle.requestArmySkill({ armyId: "blue", skillId: "probe" })).toBe(false);
    expect(() => battle.store.hurt(battle.store.units[0], 1, battle.time)).toThrow("closed battle");
    expect(session.replayRecord().attempts).toEqual(commands);
    expect(session.summary()).toMatchObject({ status: "faulted", outcome: null, winnerArmyId: null, remainingPower: null });
    expect(snapshot(battle)).toBe(before);
    const retry = new ScenarioBattle(scenario);
    expect(retry.battle.fault).toBeUndefined();
    expect(retry.advance()).toBe(true);
    expect(retry.battle.tick).toBe(1);
  });

  it("identifies clean matching code across management commits but never treats dirty or unknown source as exact", () => {
    const current = { commit: "a".repeat(40), dirty: false, sourceHash: "1".repeat(64) };
    const docsOnly = { ...current, commit: "b".repeat(40) };
    const oldRecord = { dirty: false, commit: current.commit };
    expect(compareReplayProgram(docsOnly, current)).toEqual({
      comparison: "same-source", sourceCommit: docsOnly.commit, runningCommit: current.commit, warnings: [],
    });
    expect(compareReplayProgram(oldRecord, current).comparison).toBe("same-source");
    expect(compareReplayProgram({ ...docsOnly, sourceHash: "2".repeat(64) }, current))
      .toMatchObject({ comparison: "cross-version-or-unverified", warnings: ["Program source differs or cannot be verified across commits"] });
    expect(compareReplayProgram({ ...docsOnly, dirty: true }, current).warnings[0]).toContain("uncommitted");
    expect(compareReplayProgram({}, current).warnings).toEqual(["Program commit unknown", "Program cleanliness unknown"]);
  });
});
