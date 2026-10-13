import { audioDefinitions, type AudioCueKind } from "../data/audio-rules";

export function synthesizeCue(
  kind: AudioCueKind,
  sampleRate: number,
  variant: number,
): Float32Array {
  const rule = audioDefinitions[kind];
  const data = new Float32Array(
    Math.max(1, Math.ceil(Math.max(1, sampleRate) * rule.seconds)),
  );
  let seed = (variant + 1) * 1234567;
  let filteredHorn = 0;
  for (let i = 0; i < data.length; i++) {
    const t = i / Math.max(1, sampleRate),
      p = i / data.length;
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const noise = seed / 2147483648 - 1;
    let frequency = rule.frequency * (1 + variant * 0.018);
    if (kind === "victory" || kind === "defeat") {
      const notes =
        kind === "victory" ? [1, 1.25, 1.5, 2] : [1, 0.89, 0.75, 0.5];
      frequency *= notes[Math.min(3, Math.floor(p * 4))];
    }
    const sweep =
      kind === "mageCharge" || kind === "ranger" ? 1 + p * 2 : 1 - p * 0.55;
    const phase = 2 * Math.PI * frequency * t * sweep;
    const metallic = Math.sin(phase + Math.sin(phase * 2.7) * 2);
    const saw = 2 * ((phase / (2 * Math.PI)) % 1) - 1;
    const sawDetuned = 2 * (((phase * 1.006) / (2 * Math.PI)) % 1) - 1;
    filteredHorn +=
      (1 - Math.exp((-2 * Math.PI * 900) / Math.max(1, sampleRate))) *
      ((saw + sawDetuned) * 0.5 - filteredHorn);
    const tone = kind === "horn" ? filteredHorn : Math.sin(phase);
    let envelope = Math.min(1, t / 0.006) * Math.exp(-p * 6);
    if (kind === "horn")
      envelope = Math.min(1, p * 6) * Math.min(1, (1 - p) * 6);
    if (kind === "victory" || kind === "defeat")
      envelope = Math.sin(((p * 4) % 1) * Math.PI) * (1 - p * 0.5);
    if (kind === "ambient") envelope = 1;
    if (kind === "charge") envelope += 0.4 * Math.exp(-Math.abs(t - 0.15) * 55);
    const value =
      (tone * 0.45 + metallic * rule.metal * 0.35 + noise * rule.noise * 0.6) *
      envelope;
    data[i] = Math.min(1, Math.max(-1, Number.isFinite(value) ? value : 0));
  }
  return data;
}
