import { afterEach, describe, expect, it, vi } from "vitest";
import { BattleEngine } from "../src/expedition/battle/engine";
import { trialSetup } from "../src/expedition/trials/setup";
import { BattleEffects } from "../src/expedition/rendering/battle-effects";
import { selectRemains } from "../src/expedition/rendering/remains";
import { presentationRules as P } from "../src/expedition/data/presentation";
import { BattleAudio } from "../src/expedition/app/battle-audio";
import {
  skillFeedback,
  feedbackButtons,
} from "../src/expedition/ui/skill-feedback";
import { drawPixelUnit } from "../src/expedition/rendering/pixel-unit";
import { expeditionUnitVisuals } from "../src/data/unit-visuals";
import {
  readTrialAction,
  updateTrialHud,
  trialSelectors,
} from "../src/expedition/ui/trials-view";
import { TrialSession } from "../src/expedition/trials/session";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
describe("Step 5 bounded presentation without losing soldiers", () => {
  it("emits hit and block feedback from real ordinary damage rather than a separate fake event", () => {
    const battle = new BattleEngine(trialSetup("A", "warrior", 1));
    for (const u of battle.store.units) {
      u.attackAt = -1;
      u.cooldown = 99;
    }
    const source = battle.store.units.find(
      (u) => u.team === 0 && !u.hero && u.kind === "infantry",
    )!;
    source.x = 480;
    source.y = 500;
    for (const [i, kind] of (["archer", "infantry"] as const).entries()) {
      const target = battle.store.units.find(
        (u) => u.team === 1 && u.kind === kind,
      )!;
      target.x = 480;
      target.y = 490;
      source.attackTarget = target.id;
      source.attackAt = (i + 1) * 0.1;
      const hp = target.hp;
      battle.combat.tick(source.attackAt);
      const feedback = battle.events.presentation.find(
        (e) =>
          e.targetId === target.id &&
          e.kind === (kind === "archer" ? "hit" : "block"),
      );
      expect(target.hp).toBeLessThan(hp);
      expect(feedback?.amount).toBeCloseTo(hp - target.hp);
    }
  });
  it("limits corpses independently and retains recent harmless graves until the next battle", () => {
    const battle = new BattleEngine(trialSetup("B", "warrior", 1));
    const ids = battle.store.units
      .filter((u) => u.team === 0 && !u.hero)
      .map((u) => u.id);
    for (const u of battle.store.units)
      if (!u.hero) battle.store.hurt(u, 1000, 1);
    const remains = selectRemains(battle.view.store.units, 2);
    expect(remains.corpses).toHaveLength(P.corpseLimit);
    expect(remains.graves).toHaveLength(P.graveLimit);
    expect(new Set(remains.graves.map((u) => u.id)).size).toBe(P.graveLimit);
    expect(selectRemains(battle.view.store.units, 50).graves).toHaveLength(40);
    expect(selectRemains(battle.view.store.units, 50).corpses).toHaveLength(0);
    expect(battle.store.deadRosterIds()).toHaveLength(ids.length);
    expect(
      selectRemains(
        new BattleEngine(trialSetup("B", "warrior", 1)).view.store.units,
        0,
      ).graves,
    ).toHaveLength(0);
    expect(battle.store.units.filter((u) => u.hp <= 0)).toHaveLength(200);
  });
  it("prioritizes actual impacts and skills above normal cosmetic saturation without dropping death facts", () => {
    const battle = new BattleEngine(trialSetup("B", "warrior", 1));
    for (const u of battle.store.units.filter((u) => u.team === 1)) {
      battle.store.hurt(u, 1000, 0.1);
      battle.events.present("hit", 10, 0.1, null, u.id, u);
    }
    for (const kind of ["charge", "brace", "spell"] as const)
      battle.events.present(kind, 40, 0.1, null, null, battle.hero);
    expect(battle.statistics.kills).toBe(96);
    expect(
      battle.events.presentation.filter((e) => e.kind === "hit"),
    ).toHaveLength(P.maxNormalPerTick);
    expect(
      battle.events.presentation.filter((e) => e.kind === "death"),
    ).toHaveLength(P.maxDeathPerTick);
    for (const kind of ["charge", "brace", "spell"])
      expect(battle.events.presentation.some((e) => e.kind === kind)).toBe(
        true,
      );
  });
  it("freezes shake on pause, ages it in real presentation time and can disable it", () => {
    const battle = new BattleEngine(trialSetup("A", "warrior", 1));
    battle.events.present("slash", 60, 0, battle.hero.id, null, battle.hero);
    const effects = new BattleEffects(),
      before = battle.store.units.map((u) => u.hp);
    const start = effects.update(battle.view, { elapsed: 0.05 });
    expect(start.x || start.y).not.toBe(0);
    expect(effects.update(battle.view, { elapsed: 5, paused: true })).toEqual(
      start,
    );
    expect(
      effects.update(battle.view, { elapsed: 0.01, shake: false }),
    ).toEqual({ x: 0, y: 0 });
    for (let i = 0; i < 30; i++) effects.update(battle.view, { elapsed: 0.01 });
    expect(effects.update(battle.view, { elapsed: 0.01 })).toEqual({
      x: 0,
      y: 0,
    });
    expect(battle.store.units.map((u) => u.hp)).toEqual(before);
    expect(battle.tick).toBe(0);
  });
  it("retains changing attack silhouettes at every LOD instead of static points", () => {
    for (const lod of [0, 1, 2, 3, 4] as const)
      for (const visual of expeditionUnitVisuals) {
        const calls: unknown[] = [];
        const context = new Proxy(
          {},
          {
            get:
              (_target, key) =>
              (...args: unknown[]) => {
                if (["fillRect", "rotate", "translate"].includes(String(key)))
                  calls.push([key, ...args]);
              },
          },
        );
        drawPixelUnit(
          context as CanvasRenderingContext2D,
          visual,
          "player",
          "attack",
          lod,
          0.2,
          0,
        );
        const first = JSON.stringify(calls);
        calls.length = 0;
        drawPixelUnit(
          context as CanvasRenderingContext2D,
          visual,
          "player",
          "attack",
          lod,
          0.7,
          0,
        );
        expect(JSON.stringify(calls)).not.toBe(first);
      }
  });
  it("falls gradually rather than instantly using the same death-state cache", () => {
    const rotate = vi.fn(),
      context = new Proxy(
        {},
        { get: (_t, k) => (k === "rotate" ? rotate : () => undefined) },
      );
    const angles = [];
    for (const phase of [0, 0.4, 0.8]) {
      rotate.mockClear();
      drawPixelUnit(
        context as CanvasRenderingContext2D,
        expeditionUnitVisuals[0],
        "player",
        "death",
        0,
        phase,
        0,
      );
      angles.push(rotate.mock.calls[0][0]);
    }
    expect(angles).toEqual([0, Math.PI / 4, Math.PI / 2]);
  });
  it("defaults sound on but does not create a context without a gesture, and gracefully rejects unsupported audio", () => {
    const create = vi.fn();
    vi.stubGlobal(
      "AudioContext",
      class {
        constructor() {
          create();
          throw new Error("unsupported");
        }
      },
    );
    const battle = new BattleEngine(trialSetup("A", "warrior", 1));
    for (let i = 0; i < 20; i++)
      battle.events.present("charge", 1, 0, null, null, battle.hero);
    const audio = new BattleAudio();
    audio.consume(battle.view, false);
    expect(create).not.toHaveBeenCalled();
    expect(audio.enabled).toBe(true);
    expect(() => audio.unlock()).not.toThrow();
    expect(create).toHaveBeenCalledOnce();
    audio.consume(battle.view, false);
    expect(audio.diagnostics.voices).toBe(0);
    audio.dispose();
    vi.stubGlobal(
      "AudioContext",
      class {
        constructor() {
          throw new Error("unsupported");
        }
      },
    );
    const unavailable = new BattleAudio();
    unavailable.toggle();
    expect(unavailable.enabled).toBe(false);
  });
  it("routes loadout selection through actions and provides all feedback labels and optional controls", () => {
    for (const [loadout, count] of [
      ["line", 116],
      ["flank", 96],
      ["pike", 100],
    ] as const) {
      const friendly = { textContent: "" },
        enemy = { textContent: "" };
      const root = {
        querySelector: (selector: string) =>
          selector === trialSelectors.bind("friendly")
            ? friendly
            : selector === trialSelectors.bind("enemy")
              ? enemy
              : null,
      };
      updateTrialHud(
        root as unknown as HTMLElement,
        new TrialSession({
          trialId: null,
          hero: "warrior",
          seed: 1,
          showcase: true,
          loadout,
        }),
      );
      expect(friendly.textContent).toBe(String(count));
      expect(enemy.textContent).toBe("88");
    }
    expect(
      readTrialAction({
        dataset: { trialAction: "loadout", loadout: "flank" },
      } as unknown as HTMLButtonElement),
    ).toEqual({ type: "loadout", loadout: "flank" });
    expect(
      readTrialAction({
        dataset: { trialAction: "loadout", loadout: "bad" },
      } as unknown as HTMLButtonElement),
    ).toBeNull();
    expect(Object.values(skillFeedback).every((text) => text.length > 0)).toBe(
      true,
    );
    expect(feedbackButtons()).toContain('data-action="shake"');
    expect(feedbackButtons(true)).toContain('data-trial-action="sound"');
    const session = new TrialSession({
      trialId: "A",
      hero: "warrior",
      seed: 1,
    });
    session.dispatch({ type: "pause" });
    session.dispatch({ type: "skill" });
    const feedback = { textContent: "" };
    const root = {
      querySelector: (selector: string) =>
        selector === trialSelectors.bind("feedback") ? feedback : null,
    };
    updateTrialHud(root as unknown as HTMLElement, session);
    expect(feedback.textContent).toContain("暫停");
    updateTrialHud(root as unknown as HTMLElement, session, false);
    expect(feedback.textContent).toBe("");
  });
});
