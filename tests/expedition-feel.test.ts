import { afterEach, describe, expect, it, vi } from "vitest";
import { BattleEvents } from "../src/expedition/battle/events";
import { SkillPresentation } from "../src/expedition/app/skill-presentation";
import { ParticlePool } from "../src/expedition/rendering/particles";
import { TraumaShake } from "../src/expedition/rendering/shake";
import { UnitFrameCache } from "../src/expedition/rendering/unit-cache";
import { feelRules as F } from "../src/expedition/data/feel-rules";
import { BattleEffects } from "../src/expedition/rendering/battle-effects";
import { BattleEngine } from "../src/expedition/battle/engine";
import { trialSetup } from "../src/expedition/trials/setup";
import { BattleClock } from "../src/expedition/app/battle-clock";
import { expeditionBalance as B } from "../src/expedition/data/balance";

afterEach(() => vi.unstubAllGlobals());
const canvasContext = () =>
  new Proxy(
    {},
    {
      get: (target: Record<PropertyKey, unknown>, key) => {
        if (!(key in target))
          target[key] =
            key === "createRadialGradient"
              ? () => ({ addColorStop: vi.fn() })
              : vi.fn();
        return target[key];
      },
    },
  ) as unknown as CanvasRenderingContext2D;
const cast = (
  events: BattleEvents,
  id: number,
  killed = false,
  type: "skillCast" | "skillHit" = "skillHit",
) =>
  events.publish(
    { type, amount: 52, skill: "warrior", castId: id, killed },
    1,
    0,
    1,
    { x: 400, y: 500 },
  );
describe("Round 1 bounded, truthful presentation", () => {
  it("bounds particle buffers and ages particles without allocations or state changes", () => {
    const events = new BattleEvents("pool");
    events.present("spell", 1, 0, 0, null, { x: 1, y: 2 });
    const pool = new ParticlePool(),
      x = pool.x;
    for (let i = 0; i < 1000; i++) pool.burst(events.presentation[0]);
    expect(pool.activeCount).toBe(F.particleCapacity);
    expect(pool.life).toHaveLength(600);
    for (let i = 0; i < 6; i++) pool.update(0.1);
    expect(pool.activeCount).toBe(0);
    expect(pool.x).toBe(x);
    pool.reset();
    expect(pool.activeCount).toBe(0);
  });
  it("batches cosmetic drawing without dropping any live particle or allocating new buffers", () => {
    const events = new BattleEvents("draw-pool"),
      pool = new ParticlePool(),
      context = canvasContext();
    events.present("spell", 1, 0, 0, null, { x: 1, y: 2 });
    for (let i = 0; i < 30; i++) pool.burst(events.presentation[0]);
    const x = pool.x;
    pool.draw(context);
    expect(context.fillRect).toHaveBeenCalledTimes(600);
    expect(context.fill).not.toHaveBeenCalled();
    expect(pool.x).toBe(x);
    expect(pool.activeCount).toBe(600);
    expect(context.globalAlpha).toBe(1);
  });
  it("consumes each event once across render refresh and resets on a new session", () => {
    const battle = new BattleEngine(trialSetup("A", "warrior", 1));
    const hp = battle.store.units.map((u) => u.hp),
      effects = new BattleEffects();
    battle.events.present("death", 1, 0, null, null, battle.hero);
    effects.update(battle.view, { elapsed: 0 });
    expect(effects.particles.activeCount).toBe(F.deathParticles);
    effects.update(battle.view, { elapsed: 0 });
    expect(effects.particles.activeCount).toBe(F.deathParticles);
    expect(battle.store.units.map((u) => u.hp)).toEqual(hp);
    effects.update(new BattleEngine(trialSetup("A", "warrior", 1)).view, {
      elapsed: 0,
    });
    expect(effects.particles.activeCount).toBe(0);
  });
  it("trauma decays, pauses and obeys reduced motion", () => {
    const shake = new TraumaShake();
    shake.add(0.6);
    const first = shake.update(0.05, false, true);
    expect(Math.max(Math.abs(first.x), Math.abs(first.y))).toBeLessThanOrEqual(
      8,
    );
    expect(shake.update(1, true, true)).toEqual(first);
    expect(shake.update(0, false, false)).toEqual({ x: 0, y: 0 });
    shake.add(0.6);
    for (let i = 0; i < 10; i++) shake.update(0.1, false, true);
    expect(shake.update(0, false, true)).toEqual({ x: 0, y: 0 });
  });
  it("counts actual killed flags by cast ID and publishes immutable labels", () => {
    const events = new BattleEvents("skill"),
      presentation = new SkillPresentation();
    presentation.attach(events, 0);
    cast(events, 1, false, "skillCast");
    cast(events, 1, true);
    cast(events, 1, false);
    cast(events, 1, true);
    presentation.advance(0.2, false, false, 1);
    presentation.advance(0.11, false, false, 1);
    expect(presentation.frame(1, 12, true, true).banner).toContain("擊倒 2");
    cast(events, 2, false, "skillCast");
    cast(events, 2, false);
    presentation.advance(0.25, false, false, 1);
    presentation.advance(0.06, false, false, 1);
    expect(presentation.frame(2, 12, true, true).banner).toContain("擊倒 0");
    for (let i = 0; i < 30; i++)
      events.publish(
        { type: "damage", amount: 3, observation: null },
        2,
        1,
        0,
        { x: 1, y: 2 },
      );
    const frame = presentation.frame(2, 12, true, true);
    expect(frame.labels).toHaveLength(F.labelsLimit);
    expect(Object.isFrozen(frame)).toBe(true);
    expect(Object.isFrozen(frame.labels)).toBe(true);
    presentation.dispose();
    cast(events, 2, true);
  });
  it("caps flashes to under three per second and disables motion at higher speed or reduced motion", () => {
    const events = new BattleEvents("flash"),
      presentation = new SkillPresentation();
    presentation.attach(events, 0);
    presentation.advance(0, false, false, 1);
    cast(events, 1);
    expect(
      presentation.frame(1, 12, true, true).flashAlpha,
    ).toBeLessThanOrEqual(0.12);
    expect(presentation.timeScale()).toBe(0.4);
    presentation.advance(0.1, false, false, 1);
    cast(events, 2);
    expect(presentation.frame(1, 12, true, true).flashAlpha).toBe(0);
    presentation.advance(0.25, false, false, 1);
    cast(events, 3);
    expect(presentation.frame(1, 12, true, true).flashAlpha).toBeGreaterThan(0);
    presentation.advance(0, false, false, 4);
    expect(presentation.timeScale()).toBe(1);
    presentation.advance(0, false, true, 1);
    cast(events, 4);
    const frame = presentation.frame(12, 12, true, true);
    expect(frame.flashAlpha).toBe(0);
    expect(frame.trauma).toBe(0);
    expect(frame.readyPulse).toBe(false);
    expect(presentation.timeScale()).toBe(1);
  });
  it("notifies cooldown readiness once and bases charge intensity on target count", () => {
    const events = new BattleEvents("ready"),
      presentation = new SkillPresentation();
    presentation.attach(events, 0);
    presentation.frame(0, 0, true, true);
    expect(presentation.drainAudioSignals()).toEqual([]);
    presentation.frame(12, 12, true, true);
    presentation.frame(13, 12, true, true);
    expect(presentation.drainAudioSignals()).toEqual([
      { kind: "ready", strength: 0.35 },
    ]);
    events.publish({ type: "chargeImpact", amount: 10, team: 0 }, 13, 1, null, {
      x: 1,
      y: 2,
    });
    expect(presentation.frame(13, 24, true, true).trauma).toBeCloseTo(0.32);
    expect(presentation.drainAudioSignals()[0].kind).toBe("charge");
  });
  it("recoil only moves drawing, tint is cached and all frames have a hard limit", () => {
    const context = canvasContext(),
      createElement = vi.fn(() => ({
        getContext: () => context,
        width: 0,
        height: 0,
      }));
    vi.stubGlobal("document", { createElement });
    const cache = new UnitFrameCache();
    expect(cache.get("infantry", 0, "hit", 0, 0)).toBe(
      cache.get("infantry", 0, "hit", 0, 0.6),
    );
    expect(context.globalCompositeOperation).toBe("source-over");
    expect(context.globalAlpha).toBe(1);
    const kinds = [
      "infantry",
      "spearman",
      "archer",
      "cavalry",
      "warrior",
      "ranger",
      "mage",
    ] as const;
    for (const kind of kinds)
      for (const team of [0, 1] as const)
        for (const state of ["idle", "walk", "attack", "hit", "death"] as const)
          for (const lod of [0, 1, 2, 3, 4] as const)
            for (let dir = 0; dir < 8; dir++)
              for (let frame = 0; frame < 8; frame++)
                cache.get(
                  kind,
                  team,
                  state,
                  lod,
                  frame / 8,
                  (dir * Math.PI) / 4,
                );
    const frames = (cache as unknown as { frames: Map<string, unknown> })
      .frames;
    expect(frames.size).toBeLessThanOrEqual(F.maxUnitFrames);
    const engine = new BattleEngine(trialSetup("A", "warrior", 1)),
      unit = engine.hero;
    unit.hitUntil = B.hitFlashSeconds;
    unit.heading = 0;
    const x = unit.x;
    vi.mocked(context.translate).mockClear();
    cache.draw(context, unit, 0, 0);
    expect(context.translate).toHaveBeenNthCalledWith(1, x - 1.5, unit.y);
    expect(unit.x).toBe(x);
  });
  it("slow presentation changes wall time but not fixed-step simulation results", () => {
    const normal = new BattleEngine(trialSetup("A", "warrior", 4)),
      slow = new BattleEngine(trialSetup("A", "warrior", 4));
    for (const [engine, scale] of [
      [normal, 1],
      [slow, 0.4],
    ] as const) {
      const clock = new BattleClock();
      while (engine.tick < 80)
        clock.advance(0.01 * scale, () => {
          engine.step();
          return engine.tick < 80;
        });
    }
    expect(slow.time).toBe(normal.time);
    expect(slow.store.units.map((u) => [u.hp, u.x, u.y])).toEqual(
      normal.store.units.map((u) => [u.hp, u.x, u.y]),
    );
  });
});
