import { expect, it } from "vitest";
import { b5Scenario, rejoinScenario } from "../src/idlearmy/data/b5-scenarios";
import { ScenarioBattle } from "../src/idlearmy/battle/scenario-battle";
import { auditFront } from "./fixtures/idlearmy-front-audit";

it.each(["A", "E", "reinforce", "elite", "officer", "narrow"] as const)(
  "B.5.1 uses the same setup and engages legally: %s", key => {
    const before = b5Scenario(key, "play"), after = rejoinScenario(key);
    const strip = ({ rulesVersion: _rules, configurationVersion: _configuration, ...setup }: typeof before) => setup;
    expect(strip(after)).toEqual(strip(before));
    const original = new ScenarioBattle(before), current = new ScenarioBattle(after);
    expect(current.battle.store.units.map(u => u.stats)).toEqual(original.battle.store.units.map(u => u.stats));
    expect(current.battle.hz).toBe(20);
    expect(current.battle.configuration.limits.battleSeconds).toBe(120);
    original.dispose(); current.dispose();
    const traces = [before, after].map(scene => auditFront(scene, key === "narrow" ? 360 : 2400, true));
    const [old, next] = traces;
    console.info("REJOIN", key, JSON.stringify(traces.map(t => ({ tick: t.tick, over: t.over, longest: t.longest,
      hits: t.impacts.length, reversals: t.reversals, turns: t.turns, dead: t.dead, walls: t.walls, severe: t.severe }))));
    expect(next.walls + next.repeat + next.severe).toBe(0);
    expect(next.maxStrikeWait).toBeLessThan(3);
    expect(next.impacts.length).toBeGreaterThan(75);
    if (key !== "narrow") expect(next.result).not.toBeNull();
    if (key === "elite") {
      expect(next.over?.[0]).toBeLessThan(old.over![0]);
      expect(next.over?.[1]).toBeLessThanOrEqual(old.over![1]);
    }
    if (key === "officer") expect(next.impacts.filter(e => e.from === 0 && e.tick > 65).length).toBeGreaterThan(5);
  }, 40000);
