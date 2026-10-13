import { afterEach, describe, expect, it, vi } from "vitest";
import { crowdStrength, planAudioCues } from "../src/expedition/app/audio-cues";
import { synthesizeCue } from "../src/expedition/app/audio-synth";
import { BattleAudio } from "../src/expedition/app/battle-audio";
import {
  audioDefinitions,
  audioRules,
} from "../src/expedition/data/audio-rules";
import { PresentationPreferenceStore } from "../src/expedition/platform/presentation-preferences";
import { BattleEngine } from "../src/expedition/battle/engine";
import { trialSetup } from "../src/expedition/trials/setup";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
function fakeAudio() {
  const start = vi.fn(),
    stop = vi.fn(),
    close = vi.fn(() => Promise.resolve());
  const suspend = vi.fn(() => Promise.resolve());
  const source = () => ({
    buffer: null,
    loop: false,
    playbackRate: { value: 1 },
    onended: null,
    start,
    stop,
    connect: vi.fn(),
    disconnect: vi.fn(),
  });
  const gain = () => ({
    gain: { value: 0, setTargetAtTime: vi.fn() },
    connect: vi.fn(),
    disconnect: vi.fn(),
  });
  class Context {
    static instance: Context;
    static options?: AudioContextOptions;
    currentTime = 1;
    sampleRate = 8000;
    state = "running";
    destination = {};
    constructor(options?: AudioContextOptions) {
      Context.instance = this;
      Context.options = options;
    }
    createBuffer = (_channels: number, length: number) => ({
      getChannelData: () => new Float32Array(length),
    });
    createBufferSource = source;
    createGain = gain;
    createDynamicsCompressor = () => ({
      threshold: { value: 0 },
      ratio: { value: 0 },
      connect: vi.fn(),
    });
    resume = () => Promise.resolve();
    suspend = suspend;
    close = close;
  }
  vi.stubGlobal("AudioContext", Context);
  return { Context, start, stop, close, suspend };
}
describe("Feel pass audio planning and optional preferences", () => {
  it("aggregates ordinary impacts monotonically and respects the cue/voice budget", () => {
    const battle = new BattleEngine(trialSetup("A", "warrior", 1));
    for (let i = 0; i < 12; i++)
      battle.events.present("hit", 2, 0, null, null, battle.hero);
    const events = battle.events.presentation;
    const snapshot = JSON.stringify(events);
    const cues = planAudioCues(events, [{ kind: "horn" }, { kind: "mage" }], {
      enabled: true,
      paused: false,
      availableVoices: 2,
    });
    expect(cues.map((c) => c.kind)).toEqual(["horn", "mage"]);
    expect(
      planAudioCues(events, [], {
        enabled: true,
        paused: false,
        availableVoices: 24,
      }),
    ).toHaveLength(1);
    expect(crowdStrength(40)).toBe(1);
    expect(crowdStrength(20)).toBeGreaterThan(crowdStrength(2));
    expect(JSON.stringify(events)).toBe(snapshot);
  });
  it.each([
    { enabled: false, paused: false },
    { enabled: true, paused: true },
  ])("silences disabled/paused planning %j", (options) => {
    expect(
      planAudioCues([], [{ kind: "horn" }], {
        ...options,
        availableVoices: 24,
      }),
    ).toEqual([]);
  });
  it("generates finite deterministic bounded buffers in all three variants", () => {
    for (const kind of Object.keys(
      audioDefinitions,
    ) as (keyof typeof audioDefinitions)[]) {
      for (let variant = 0; variant < 3; variant++) {
        const buffer = synthesizeCue(kind, 8000, variant);
        expect(buffer.length).toBe(
          Math.ceil(8000 * audioDefinitions[kind].seconds),
        );
        expect(
          buffer.every((n) => Number.isFinite(n) && Math.abs(n) <= 1),
        ).toBe(true);
        expect(buffer.some((n) => Math.abs(n) > 0.001)).toBe(true);
      }
    }
    expect(synthesizeCue("hit", 8000, 0)).toEqual(
      synthesizeCue("hit", 8000, 0),
    );
    expect(synthesizeCue("hit", 8000, 0)).not.toEqual(
      synthesizeCue("hit", 8000, 1),
    );
  });
  it("is gesture-locked by default, then preloads buffers and consumes each event once", () => {
    const { start, Context } = fakeAudio();
    const battle = new BattleEngine(trialSetup("A", "warrior", 1));
    const audio = new BattleAudio();
    expect(audio.enabled).toBe(true);
    expect(audio.diagnostics.state).toBe("locked");
    audio.unlock();
    expect(Context.options?.latencyHint).toBe("balanced");
    expect(audio.diagnostics.buffers).toBe(
      Object.keys(audioDefinitions).length,
    );
    for (let i = 0; i < 20; i++)
      battle.events.present("charge", 1, 0, null, null, battle.hero);
    audio.consume(battle.view, false, 1, { active: false });
    expect(start).toHaveBeenCalledOnce();
    audio.consume(battle.view, false, 1, { active: false });
    expect(start).toHaveBeenCalledOnce();
    audio.dispose();
  });
  it("caps simultaneously active voices, stops on pause/visibility and disposes", () => {
    const { Context, close, stop, suspend } = fakeAudio();
    const battle = new BattleEngine(trialSetup("A", "warrior", 1));
    const audio = new BattleAudio();
    audio.unlock();
    for (let i = 0; i < 50; i++) {
      Context.instance.currentTime += 0.12;
      for (const kind of [
        "hit",
        "block",
        "death",
        "charge",
        "brace",
        "spell",
      ] as const)
        battle.events.present(kind, 1, i * 0.05, null, null, battle.hero);
      audio.consume(battle.view, false, 4, { active: false });
      expect(audio.diagnostics.voices).toBeLessThanOrEqual(
        audioRules.maxVoices,
      );
    }
    audio.consume(battle.view, true);
    expect(audio.diagnostics.voices).toBe(0);
    expect(stop).toHaveBeenCalled();
    audio.setVisibility(true);
    expect(suspend).toHaveBeenCalledOnce();
    audio.dispose();
    expect(close).toHaveBeenCalledOnce();
  });
  it("releases the lowest-priority ambient voice before dropping an important cue", () => {
    const { Context, start, stop } = fakeAudio();
    const battle = new BattleEngine(trialSetup("A", "warrior", 1)),
      audio = new BattleAudio();
    audio.unlock();
    for (let i = 0; i < 23; i++) {
      Context.instance.currentTime += 0.12;
      audio.consume(battle.view, false, 1, {
        active: false,
        signals: [{ kind: "horn" }],
      });
    }
    Context.instance.currentTime += 0.3;
    (
      audio as unknown as { updateAmbient: (intensity: number) => void }
    ).updateAmbient(0.1);
    expect(audio.diagnostics.voices).toBe(24);
    const started = start.mock.calls.length;
    Context.instance.currentTime += 0.12;
    audio.consume(battle.view, false, 1, {
      active: false,
      signals: [{ kind: "horn" }],
    });
    expect(start).toHaveBeenCalledTimes(started + 1);
    expect(stop).toHaveBeenCalledOnce();
    expect(audio.diagnostics.voices).toBe(24);
    audio.dispose();
  });
  it("plays start/terminal cues once per session and no stale impacts after pause", () => {
    const { start, Context } = fakeAudio();
    const battle = new BattleEngine(trialSetup("A", "warrior", 1));
    const audio = new BattleAudio();
    audio.unlock();
    audio.consume(battle.view, false);
    expect(start).toHaveBeenCalledOnce();
    Context.instance.currentTime += 1;
    audio.consume(battle.view, false);
    expect(start).toHaveBeenCalledOnce();
    battle.events.present("charge", 5, 0, null, null, battle.hero);
    audio.consume(battle.view, true);
    Context.instance.currentTime += 1;
    audio.consume(battle.view, false);
    expect(start).toHaveBeenCalledOnce();
    audio.consume(battle.view, true, 1, { result: "victory" });
    audio.consume(battle.view, true, 1, { result: "victory" });
    expect(start).toHaveBeenCalledTimes(2);
    audio.dispose();
  });
  it("fails safely when audio is unavailable or construction throws", () => {
    vi.stubGlobal("AudioContext", undefined);
    const audio = new BattleAudio();
    expect(() => audio.unlock()).not.toThrow();
    expect(() => audio.dispose()).not.toThrow();
    vi.stubGlobal(
      "AudioContext",
      class {
        constructor() {
          throw new Error("unavailable");
        }
      },
    );
    const failed = new BattleAudio();
    expect(() => failed.unlock()).not.toThrow();
    expect(() => failed.toggle()).not.toThrow();
  });
  it("reads/writes a separate validated preference key, never campaign state", () => {
    const getItem = vi.fn(() =>
        JSON.stringify({ sound: false, shake: false, damageNumbers: true }),
      ),
      setItem = vi.fn();
    const store = new PresentationPreferenceStore({ getItem, setItem });
    const value = store.load();
    expect(value).toEqual({ sound: false, shake: false, damageNumbers: true });
    store.save(value);
    expect(setItem).toHaveBeenCalledWith(
      audioRules.preferenceKey,
      JSON.stringify(value),
    );
  });
  it("never accesses Storage in trial isolation and tolerates failed preference persistence", () => {
    const getItem = vi.fn(() => {
        throw new Error("blocked");
      }),
      setItem = vi.fn(() => {
        throw new Error("blocked");
      });
    const isolated = new PresentationPreferenceStore(
      { getItem, setItem },
      true,
    );
    const defaults = isolated.load();
    isolated.save(defaults);
    expect(getItem).not.toHaveBeenCalled();
    expect(setItem).not.toHaveBeenCalled();
    const normal = new PresentationPreferenceStore({ getItem, setItem });
    expect(normal.load().sound).toBe(true);
    expect(() => normal.save(defaults)).not.toThrow();
  });
});
