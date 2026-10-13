import type { StoragePort } from "./storage";
import { audioRules } from "../data/audio-rules";
export interface PresentationPreferences {
  sound: boolean;
  shake: boolean;
  damageNumbers: boolean;
}
export const defaultPresentationPreferences: Readonly<PresentationPreferences> =
  { sound: true, shake: true, damageNumbers: false };
export class PresentationPreferenceStore {
  constructor(
    private readonly storage?: StoragePort,
    private readonly isolated = false,
  ) {}
  load(): PresentationPreferences {
    const defaults = { ...defaultPresentationPreferences };
    if (!this.storage || this.isolated) return defaults;
    try {
      const input: unknown = JSON.parse(
        this.storage.getItem(audioRules.preferenceKey) ?? "null",
      );
      if (!input || typeof input !== "object") return defaults;
      for (const key of ["sound", "shake", "damageNumbers"] as const)
        if (typeof (input as Record<string, unknown>)[key] === "boolean")
          defaults[key] = (input as PresentationPreferences)[key];
    } catch {
      /* Cosmetic storage failures never interrupt a battle. */
    }
    return defaults;
  }
  save(value: PresentationPreferences): void {
    if (!this.storage || this.isolated) return;
    try {
      this.storage.setItem(audioRules.preferenceKey, JSON.stringify(value));
    } catch {
      /* Optional preferences only. */
    }
  }
}
