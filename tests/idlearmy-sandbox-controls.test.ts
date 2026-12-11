import { afterEach, describe, expect, it, vi } from "vitest";
import type { BattleView } from "../src/battle-core/domain";
import { ArmyBattle } from "../src/idlearmy/battle/army-battle";
import { sandboxScenario, sandboxSetup } from "../src/idlearmy/data/sandbox";
import { runHeadless } from "../src/idlearmy/battle/headless";
import type { BattleScenario } from "../src/idlearmy/battle/scenario";
import { ScenarioBattle } from "../src/idlearmy/battle/scenario-battle";
import { mountSandbox } from "../src/idlearmy/main";
import type { BattleEventPage } from "../src/battle-core/event-window";
import { compareSnapshot, snapshot } from "./fixtures/idlearmy-contact";

const actions = ["load", "play", "speed", "tick", "finish", "officer"] as const;
type Action = (typeof actions)[number];

// Drive the actual delegated click handler and frame loop with a deterministic host.
function mount(input?: BattleScenario, preset?: string) {
  const buttons = Object.fromEntries(actions.map((action) => [action, {
    dataset: { action }, disabled: false, textContent: "", setAttribute: vi.fn(),
  }])) as Record<Action, {
    dataset: { action: Action }; disabled: boolean; textContent: string; setAttribute: ReturnType<typeof vi.fn>;
  }>;
  let listener: (event: { target: { closest: () => (typeof buttons)[Action] } }) => void;
  let scheduled: FrameRequestCallback;
  let stamp = 0, latest: BattleView;
  const status = { textContent: "" };
  const heading = { textContent: "" };
  const scenario = { value: "contact" };
  const cancelFrame = vi.fn();
  const removeListener = vi.fn();
  const root = {
    innerHTML: "",
    querySelector(selector: string) {
      if (selector === "[data-scenario]") return scenario;
      if (selector === "[data-status]") return status;
      if (selector === "h1") return heading;
      if (selector === "canvas") return {};
      const action = selector.match(/data-action="([^"]+)"/)?.[1] as Action;
      return buttons[action];
    },
    querySelectorAll: () => Object.values(buttons),
    addEventListener: (_type: string, callback: typeof listener) => { listener = callback; },
    removeEventListener: removeListener,
  };
  vi.stubGlobal("document", { title: "" });
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    scheduled = callback;
    return 1;
  });
  vi.stubGlobal("cancelAnimationFrame", cancelFrame);
  const draw = vi.fn((view: BattleView) => { latest = view; });
  const resetCamera = vi.fn();
  const consumeEvents = vi.fn<(page: BattleEventPage) => void>();
  const disposeRenderer = vi.fn();
  const remount = () => mountSandbox(root as unknown as HTMLElement, () => ({
    draw, resetCamera, drawnSoldiers: 44, consumeEvents, dispose: disposeRenderer,
  }), input, preset);
  const cleanup = remount();
  return {
    buttons, status, heading, scenario, draw, resetCamera,
    consumeEvents, cleanup, remount, cancelFrame, removeListener, disposeRenderer,
    get scheduled() { return scheduled; },
    get view() { return latest; },
    get markup() { return root.innerHTML; },
    click(action: Action) { listener({ target: { closest: () => buttons[action] } }); },
    frame(elapsedMs = 0) { stamp += elapsedMs; scheduled(stamp); },
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("consumes render events once, separates sessions and releases RAF/listeners on remount", () => {
  const ui = mount(sandboxScenario("seedProbe"));
  ui.consumeEvents.mockImplementationOnce(() => { throw new Error("camera consumer error"); });
  ui.click("tick");
  expect(ui.view.tick).toBe(1);
  expect(ui.consumeEvents).toHaveBeenCalledOnce();
  expect(ui.consumeEvents.mock.calls[0][0].events.map(e => e.type)).toEqual(["armySkillCast", "armySkillHit"]);
  ui.frame(300);
  ui.frame(300);
  expect(ui.consumeEvents).toHaveBeenCalledOnce();
  ui.click("load");
  expect(ui.consumeEvents).toHaveBeenLastCalledWith(expect.objectContaining({ sessionChanged: true, events: [] }));
  const oldFrame = ui.scheduled;
  const nextCleanup = ui.remount();
  expect(ui.cancelFrame).toHaveBeenCalledOnce();
  expect(ui.removeListener).toHaveBeenCalledOnce();
  expect(ui.disposeRenderer).toHaveBeenCalledOnce();
  const draws = ui.draw.mock.calls.length;
  oldFrame(20000);
  ui.cleanup();
  expect(ui.draw).toHaveBeenCalledTimes(draws);
  expect(ui.cancelFrame).toHaveBeenCalledOnce();
  nextCleanup();
  expect(ui.cancelFrame).toHaveBeenCalledTimes(2);
});

describe("R013 Sandbox pause and resume", () => {
  it("freezes in-flight combat with no paused-time catch-up and keeps drawing", () => {
    const original = ArmyBattle.prototype.step;
    const sessions = new Set<ArmyBattle>();
    const steps = vi.spyOn(ArmyBattle.prototype, "step").mockImplementation(function (this: ArmyBattle, ...args) {
      sessions.add(this);
      original.apply(this, args);
    });
    const ui = mount();
    ui.frame(1000);
    expect(ui.view.tick).toBe(0);
    ui.click("play");
    ui.frame(500);
    expect(ui.view.tick).toBe(0);
    for (let i = 0; i < 100 && !ui.view.combat.impacts.length; i++) ui.frame(50);
    expect(ui.view.combat.impacts.length).toBeGreaterThan(0);
    expect(sessions.size).toBe(1);
    const [battle] = sessions;
    expect(battle.store.units.some((u) => u.cooldown > battle.time)).toBe(true);
    const atPause = snapshot(battle), tick = battle.tick;
    ui.click("play");
    expect(ui.buttons.play.textContent).toBe("開始");
    const drawings = ui.draw.mock.calls.length;
    for (let i = 0; i < 5; i++) ui.frame(400);
    expect(ui.draw.mock.calls.length - drawings).toBe(5);
    compareSnapshot(snapshot(battle), atPause, "paused with live projectiles");
    expect(steps).toHaveBeenCalledTimes(tick);
    ui.click("play");
    ui.frame(2000);
    ui.frame(49);
    compareSnapshot(snapshot(battle), atPause, "no catch-up on resume");
    ui.frame(1);
    expect(battle.tick).toBe(tick + 1);
    expect(battle.time).toBeCloseTo((tick + 1) / 20, 9);
    ui.click("play");
    ui.click("tick");
    expect(battle.tick).toBe(tick + 2);
    ui.frame(5000);
    expect(battle.tick).toBe(tick + 2);
  });

  it("keeps finish separate and cannot restart a settled session except by loading a new one", () => {
    const ui = mount();
    ui.click("finish");
    ui.frame();
    expect(ui.view.tick).toBe(40);
    expect(ui.buttons.speed.textContent).toBe("1×");
    for (let i = 0; i < 30 && !ui.buttons.play.disabled; i++) ui.frame(16);
    expect(ui.view.tick).toBe(464);
    expect(ui.buttons.play.disabled).toBe(true);
    const session = ui.view.sessionId;
    for (const action of ["play", "tick", "speed", "finish"] as const) {
      expect(ui.buttons[action].disabled).toBe(true);
      ui.click(action);
      ui.frame(5000);
    }
    expect(ui.view.tick).toBe(464);
    expect(ui.view.sessionId).toBe(session);
    ui.click("load");
    expect(ui.view.sessionId).not.toBe(session);
    expect(ui.view.tick).toBe(0);
    expect(ui.resetCamera).toHaveBeenCalledOnce();
  });
});

describe("R014 Sandbox speed", () => {
  it("keeps all same-tick state across 1x, 2x, 4x and mid-battle changes with pause", () => {
    const baseline = new ArmyBattle(sandboxSetup("contact"));
    const trace = [snapshot(baseline)];
    while (!baseline.result && baseline.tick < 650) {
      baseline.step();
      trace.push(snapshot(baseline));
    }
    expect(baseline.tick).toBe(464);
    const original = ArmyBattle.prototype.step;
    let ticks: number[] = [];
    vi.spyOn(ArmyBattle.prototype, "step").mockImplementation(function (this: ArmyBattle, ...args) {
      original.apply(this, args);
      compareSnapshot(snapshot(this), trace[this.tick], `Sandbox tick ${this.tick}`);
      ticks.push(this.tick);
    });
    for (const [cycles, expected] of [[0, 1], [1, 2], [2, 4], [3, 1]] as const) {
      const ui = mount();
      ticks = [];
      expect(ui.markup).toContain('data-action="speed"');
      for (let i = 0; i < cycles; i++) ui.click("speed");
      expect(ui.buttons.speed.textContent).toBe(`${expected}×`);
      ui.click("play");
      ui.frame();
      ui.frame(50);
      expect(ui.view.tick).toBe(expected);
      for (let i = 0; i < 700 && !ui.buttons.play.disabled; i++) ui.frame(50);
      expect(ui.view.tick).toBe(464);
      expect(ticks).toEqual(Array.from({ length: 464 }, (_, i) => i + 1));
    }

    const ui = mount();
    ticks = [];
    ui.click("play");
    ui.frame();
    for (let i = 0; i < 24; i++) ui.frame(50);
    ui.click("speed");
    ui.frame(200);
    expect(ui.view.tick).toBe(24);
    ui.frame(50);
    expect(ui.view.tick).toBe(26);
    ui.click("speed");
    ui.frame();
    ui.frame(9000);
    expect(ui.view.tick).toBe(34); // The clock still caps catch-up at 8 ticks per frame.
    ui.click("play");
    ui.frame(8000);
    ui.click("play");
    ui.frame(1000);
    expect(ui.view.tick).toBe(34);
    ui.frame(25);
    expect(ui.view.tick).toBe(36); // No accumulated debt from the long frame.
    for (let i = 0; i < 700 && !ui.buttons.play.disabled; i++) ui.frame(50);
    expect(ui.view.tick).toBe(464);
    expect(ticks).toEqual(Array.from({ length: 464 }, (_, i) => i + 1));
  });
});

describe("R017/R018 Sandbox and headless share scene execution", () => {
  it("switches presets and matches headless settlement and scripted commands through the controller", () => {
    const input = sandboxScenario("seedProbe");
    const expected = runHeadless(input);
    const original = ScenarioBattle.prototype.advance;
    const sessions = new Set<ScenarioBattle>();
    vi.spyOn(ScenarioBattle.prototype, "advance").mockImplementation(function (this: ScenarioBattle) {
      sessions.add(this);
      return original.call(this);
    });
    const ui = mount();
    const contact = ui.view.sessionId;
    ui.scenario.value = "timeLimit";
    ui.click("load");
    expect(ui.view.sessionId).not.toBe(contact);
    expect(ui.view.store.alive).toEqual([22, 11]);
    ui.click("finish");
    for (let i = 0; i < 65 && !ui.buttons.play.disabled; i++) ui.frame(16);
    expect(ui.view.tick).toBe(2400);
    expect(ui.status.textContent).toContain("達時限：我方勝利");
    const timedOut = ui.view.sessionId;
    ui.scenario.value = "seedProbe";
    ui.click("load");
    expect(ui.view.sessionId).not.toBe(timedOut);
    expect(ui.view.store.alive).toEqual([22, 22]);
    expect(ui.view.tick).toBe(0);
    ui.click("finish");
    ui.frame(16);
    const probe = [...sessions].find(s => s.battle.sessionId === ui.view.sessionId)!;
    for (let i = 0; i < 30 && !ui.buttons.play.disabled; i++) ui.frame(16);
    expect(probe.summary()).toEqual(expected);
  });
});

it("opens the V4.2 frontline preset explicitly and labels the active rule, not the entry URL", () => {
  const ui = mount(undefined, "frontline");
  expect(ui.markup).toContain('value="frontline" selected');
  expect(ui.heading.textContent).toBe("IDLEARMY V4.2");
  expect(ui.status.textContent).toContain("v4-frontline-v1");
  expect(ui.view.store.alive).toEqual([26, 26]);
  ui.scenario.value = "contact";
  ui.click("load");
  expect(ui.heading.textContent).toBe("IDLEARMY V4.0");
  expect(ui.status.textContent).toContain("v4-foundation-v1");
  expect(ui.view.store.alive).toEqual([22, 22]);
});
