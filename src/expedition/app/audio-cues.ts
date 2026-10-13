import {
  audioDefinitions,
  audioRules,
  type AudioCueKind,
} from "../data/audio-rules";
import type { PresentationEvent } from "../model";

export interface AudioCue {
  kind: AudioCueKind;
  strength: number;
  priority: number;
}
export interface AudioSignal {
  kind: AudioCueKind;
  strength?: number;
}
export function crowdStrength(count: number): number {
  return Math.min(1, Math.log2(1 + Math.max(0, count)) / Math.log2(41));
}
export function planAudioCues(
  events: readonly Readonly<PresentationEvent>[],
  signals: readonly AudioSignal[],
  options: { enabled: boolean; paused: boolean; availableVoices: number },
): AudioCue[] {
  if (!options.enabled || options.paused || options.availableVoices <= 0)
    return [];
  const counts = new Map<AudioCueKind, number>();
  for (const event of events) {
    const kind: AudioCueKind =
      event.kind === "slash"
        ? "warrior"
        : event.kind === "spell"
          ? "mage"
          : event.kind === "skill"
            ? "warrior"
            : event.kind;
    counts.set(kind, (counts.get(kind) ?? 0) + 1);
  }
  const cues: AudioCue[] = [...counts].map(([kind, count]) => ({
    kind,
    strength: crowdStrength(count),
    priority: audioDefinitions[kind].priority,
  }));
  for (const signal of signals) {
    const old = cues.find((cue) => cue.kind === signal.kind);
    const strength = Math.min(1, Math.max(0, signal.strength ?? 0.8));
    if (old) old.strength = Math.max(old.strength, strength);
    else
      cues.push({
        kind: signal.kind,
        strength,
        priority: audioDefinitions[signal.kind].priority,
      });
  }
  return cues
    .sort((a, b) => b.priority - a.priority || b.strength - a.strength)
    .slice(0, Math.min(options.availableVoices, audioRules.maxCuesPerWindow));
}
