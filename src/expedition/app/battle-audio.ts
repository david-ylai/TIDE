import { PresentationCursor } from "../battle/events";
import type { BattleView } from "../model";
import {
  audioDefinitions,
  audioRules as R,
  type AudioCueKind,
} from "../data/audio-rules";
import { planAudioCues, type AudioCue, type AudioSignal } from "./audio-cues";
import { synthesizeCue } from "./audio-synth";

interface Voice {
  source: AudioBufferSourceNode;
  gain: GainNode;
  priority: number;
}
export interface AudioLifecycle {
  active?: boolean;
  result?: "victory" | "defeat" | null;
  signals?: readonly AudioSignal[];
}
export class BattleAudio {
  enabled = true;
  private context?: AudioContext;
  private master?: GainNode;
  private readonly buffers = new Map<AudioCueKind, AudioBuffer[]>();
  private readonly voices: Voice[] = [];
  private ambient?: Voice;
  private readonly cursor = new PresentationCursor();
  private pending: Readonly<import("../model").PresentationEvent>[] = [];
  private signals: AudioSignal[] = [];
  private session = "";
  private started = false;
  private finished = false;
  private windowAt = -1;
  private ambientAt = 0;
  private hidden = false;
  private disposed = false;
  get diagnostics() {
    return {
      enabled: this.enabled,
      state: this.context?.state ?? "locked",
      voices: this.voices.length + Number(Boolean(this.ambient)),
      buffers: this.buffers.size,
      baseLatencySeconds: this.context?.baseLatency ?? 0,
    };
  }
  unlock(): void {
    if (this.disposed || !this.enabled || this.hidden) return;
    try {
      if (!this.context) {
        if (typeof AudioContext === "undefined") return;
        const context = new AudioContext({ latencyHint: R.latencyHint });
        this.context = context;
        const master = context.createGain(),
          compressor = context.createDynamicsCompressor();
        master.gain.value = R.masterGain;
        compressor.threshold.value = R.compressorThreshold;
        compressor.ratio.value = R.compressorRatio;
        master.connect(compressor);
        compressor.connect(context.destination);
        this.master = master;
        for (const kind of Object.keys(audioDefinitions) as AudioCueKind[]) {
          this.buffers.set(
            kind,
            Array.from({ length: R.variants }, (_, variant) => {
              const values = synthesizeCue(kind, context.sampleRate, variant);
              const buffer = context.createBuffer(
                1,
                values.length,
                context.sampleRate,
              );
              buffer.getChannelData(0).set(values);
              return buffer;
            }),
          );
        }
      }
      void this.context.resume().catch(() => undefined);
    } catch {
      this.stopAll();
      void this.context?.close().catch(() => undefined);
      this.context = undefined;
      this.master = undefined;
      this.buffers.clear();
    }
  }
  toggle(): void {
    this.enabled = !this.enabled;
    if (this.enabled) this.unlock();
    else this.stopAll();
  }
  setVisibility(hidden: boolean): void {
    this.hidden = hidden;
    if (hidden) {
      this.stopAll();
      void this.context?.suspend().catch(() => undefined);
    } else if (this.context && this.enabled)
      void this.context.resume().catch(() => undefined);
  }
  consume(
    battle: BattleView,
    paused: boolean,
    speed = 1,
    lifecycle: AudioLifecycle = {},
  ): void {
    if (this.disposed) return;
    if (this.session !== battle.sessionId) {
      this.session = battle.sessionId;
      this.started = false;
      this.finished = false;
      this.pending.length = 0;
      this.signals.length = 0;
      this.windowAt = -1;
      this.stopAll();
    }
    const fresh = this.cursor.consume(battle.sessionId, battle.combat.events);
    const context = this.context;
    if (
      !context ||
      !this.master ||
      !this.enabled ||
      this.hidden ||
      context.state !== "running"
    )
      return;
    if (lifecycle.result && !this.finished) {
      this.finished = true;
      this.stopAll();
      this.play({ kind: lifecycle.result, strength: 0.9, priority: 5 }, speed);
    }
    if (paused) {
      this.pending.length = 0;
      this.signals.length = 0;
      if (!lifecycle.result) this.stopAll();
      return;
    }
    if (lifecycle.active !== false && !this.started) {
      this.started = true;
      this.signals.push({ kind: "horn" });
    }
    this.pending.push(...fresh);
    if (this.pending.length > 256)
      this.pending.splice(0, this.pending.length - 256);
    this.signals.push(...(lifecycle.signals ?? []));
    if (this.signals.length > 32)
      this.signals.splice(0, this.signals.length - 32);
    if (context.currentTime - this.windowAt >= R.windowSeconds) {
      this.windowAt = context.currentTime;
      const cues = planAudioCues(this.pending, this.signals, {
        enabled: this.enabled,
        paused: false,
        availableVoices: R.maxVoices,
      });
      for (const cue of cues) this.play(cue, speed);
      const intensity = Math.min(
        0.25,
        this.pending.filter((e) => e.kind === "hit" || e.kind === "block")
          .length / 160,
      );
      this.updateAmbient(speed === 1 ? intensity : 0);
      this.pending.length = 0;
      this.signals.length = 0;
    }
    if (speed !== 1) this.stopAmbient();
  }
  private play(cue: AudioCue, speed: number): void {
    const context = this.context,
      master = this.master,
      buffers = this.buffers.get(cue.kind);
    if (!context || !master || !buffers?.length) return;
    if (
      this.voices.length + Number(Boolean(this.ambient)) >= R.maxVoices &&
      this.ambient &&
      cue.priority > this.ambient.priority
    )
      this.stopAmbient();
    if (this.voices.length + Number(Boolean(this.ambient)) >= R.maxVoices) {
      let low = 0;
      for (let i = 1; i < this.voices.length; i++)
        if (this.voices[i].priority < this.voices[low].priority) low = i;
      if (!this.voices.length || this.voices[low].priority >= cue.priority)
        return;
      this.release(this.voices[low]);
    }
    try {
      const source = context.createBufferSource(),
        gain = context.createGain();
      source.buffer = buffers[Math.floor(Math.random() * buffers.length)];
      source.playbackRate.value = 1 + (Math.random() * 2 - 1) * R.variation;
      gain.gain.value =
        R.cueGain * cue.strength * (speed === 1 ? 1 : R.fastGain);
      source.connect(gain);
      gain.connect(master);
      const voice = { source, gain, priority: cue.priority };
      this.voices.push(voice);
      source.onended = () => this.release(voice, false);
      source.start();
    } catch {
      /* Audio failure remains cosmetic. */
    }
  }
  private updateAmbient(intensity: number): void {
    const context = this.context;
    if (
      !context ||
      !this.master ||
      context.currentTime - this.ambientAt < R.ambientSeconds
    )
      return;
    this.ambientAt = context.currentTime;
    if (intensity <= 0) {
      this.stopAmbient();
      return;
    }
    try {
      if (!this.ambient && this.voices.length < R.maxVoices) {
        const source = context.createBufferSource(),
          gain = context.createGain();
        source.buffer = this.buffers.get("ambient")![0];
        source.loop = true;
        source.connect(gain);
        gain.connect(this.master);
        gain.gain.value = 0;
        this.ambient = { source, gain, priority: -1 };
        source.start();
      }
      this.ambient?.gain.gain.setTargetAtTime(
        intensity * R.ambientGain,
        context.currentTime,
        0.08,
      );
    } catch {
      this.stopAmbient();
    }
  }
  private release(voice: Voice, stop = true): void {
    const index = this.voices.indexOf(voice);
    if (index >= 0) this.voices.splice(index, 1);
    voice.source.onended = null;
    try {
      if (stop) voice.source.stop();
      voice.source.disconnect();
      voice.gain.disconnect();
    } catch {
      /* Already ended. */
    }
  }
  private stopAmbient(): void {
    if (this.ambient) {
      this.release(this.ambient);
      this.ambient = undefined;
    }
  }
  private stopAll(): void {
    for (const voice of [...this.voices]) this.release(voice);
    this.stopAmbient();
  }
  dispose(): void {
    this.disposed = true;
    this.stopAll();
    this.pending.length = 0;
    this.signals.length = 0;
    void this.context?.close().catch(() => undefined);
  }
}
