import type { BattlePresentationPhase, BattleState, Phase } from "../app/game-types";
import { presentationSettings } from "../data/presentation-settings";

export class GameAudio {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private muted = false;
  private nextMenuDrumAt = 0;
  private nextMarchAt = 0;
  private nextCasualtyAt = 0;
  private nextVolleyAt = 0;
  private battleId: string | null = null;
  private lastPresentationPhase: BattlePresentationPhase | null = null;
  private lastFormationRevision = 0;
  private lastDeaths = 0;
  private lastProjectileCount = 0;

  unlock(): void {
    if (this.muted || typeof window === "undefined" || typeof window.AudioContext === "undefined") return;
    if (!this.context) {
      this.context = new window.AudioContext();
      this.master = this.context.createGain();
      this.master.gain.value = 0.16;
      this.master.connect(this.context.destination);
    }
    if (this.context.state === "suspended") void this.context.resume();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.master && this.context) {
      this.master.gain.setTargetAtTime(muted ? 0 : 0.16, this.context.currentTime, 0.02);
    }
  }

  playUiClick(): void {
    if (!this.ready()) return;
    this.tone(260, 0.045, 0.16, "square", 330);
  }

  update(screen: Phase, battle: BattleState | null): void {
    if (!this.ready()) return;
    const time = this.context!.currentTime;
    if (screen === "MAIN_MENU") {
      if (time >= this.nextMenuDrumAt) {
        this.tone(58, 0.28, 0.28, "sine", 42);
        this.nextMenuDrumAt = time + presentationSettings.audio.menuDrumInterval;
      }
      return;
    }
    if (!battle || (screen !== "BATTLE" && screen !== "PAUSED") || screen === "PAUSED") return;
    this.syncBattle(battle);
    this.playPresentationPhase(battle);
    this.playFormationChange(battle);
    this.playMarchPulse(battle, time);
    this.playCasualtyPulse(battle, time);
    this.playVolleyPulse(battle, time);
  }

  private syncBattle(battle: BattleState): void {
    if (this.battleId === battle.battleId) return;
    this.battleId = battle.battleId;
    this.lastPresentationPhase = null;
    this.lastFormationRevision = battle.presentation?.formationRevision ?? 0;
    this.lastDeaths = 0;
    this.lastProjectileCount = 0;
    this.nextMarchAt = 0;
    this.nextCasualtyAt = 0;
    this.nextVolleyAt = 0;
  }

  private playPresentationPhase(battle: BattleState): void {
    const phase = battle.presentation?.phase;
    if (!phase || phase === this.lastPresentationPhase) return;
    this.lastPresentationPhase = phase;
    if (phase === "DEPLOYMENT") this.tone(92, 0.24, 0.2, "sine", 68);
    else if (phase === "OPENING_VOLLEY") this.tone(520, 0.11, 0.1, "triangle", 860);
    else if (phase === "CLASH") this.tone(72, 0.32, 0.3, "sawtooth", 45);
    else if (phase === "ROUT") this.tone(180, 0.46, 0.16, "triangle", 82);
    else if (phase === "VICTORY") this.sequence([330, 440, 660], 0.13);
    else if (phase === "DEFEAT") this.sequence([180, 138, 92], 0.18);
  }

  private playFormationChange(battle: BattleState): void {
    const revision = battle.presentation?.formationRevision ?? 0;
    if (revision === this.lastFormationRevision) return;
    this.lastFormationRevision = revision;
    this.sequence([300, 420], 0.07);
  }

  private playMarchPulse(battle: BattleState, time: number): void {
    if (battle.presentation?.phase !== "ADVANCE" || time < this.nextMarchAt) return;
    this.tone(64, 0.16, 0.13, "sine", 52);
    this.nextMarchAt = time + presentationSettings.audio.marchInterval;
  }

  private playCasualtyPulse(battle: BattleState, time: number): void {
    const deaths = battle.battleStatistics.playerDeaths + battle.battleStatistics.enemyDeaths;
    if (deaths > this.lastDeaths && time >= this.nextCasualtyAt) {
      const intensity = Math.min(0.24, 0.08 + (deaths - this.lastDeaths) * 0.012);
      this.tone(116, 0.08, intensity, "square", 72);
      this.nextCasualtyAt = time + presentationSettings.audio.casualtyInterval;
    }
    this.lastDeaths = deaths;
  }

  private playVolleyPulse(battle: BattleState, time: number): void {
    const count = battle.projectiles.length;
    if (count > this.lastProjectileCount + 2 && time >= this.nextVolleyAt) {
      this.tone(690, 0.09, 0.07, "triangle", 410);
      this.nextVolleyAt = time + presentationSettings.audio.volleyInterval;
    }
    this.lastProjectileCount = count;
  }

  private sequence(frequencies: number[], spacing: number): void {
    if (!this.ready()) return;
    const start = this.context!.currentTime;
    frequencies.forEach((frequency, index) => this.tone(frequency, 0.16, 0.12, "triangle", frequency, start + index * spacing));
  }

  private tone(
    frequency: number,
    duration: number,
    volume: number,
    type: OscillatorType,
    endFrequency: number,
    startAt?: number
  ): void {
    if (!this.ready()) return;
    const context = this.context!;
    const master = this.master!;
    const start = startAt ?? context.currentTime;
    const end = start + duration;
    const oscillator = context.createOscillator();
    const envelope = context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(Math.max(1, frequency), start);
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(1, endFrequency), end);
    envelope.gain.setValueAtTime(Math.max(0.001, volume), start);
    envelope.gain.exponentialRampToValueAtTime(0.001, end);
    oscillator.connect(envelope);
    envelope.connect(master);
    oscillator.start(start);
    oscillator.stop(end);
  }

  private ready(): boolean {
    return !this.muted && this.context !== null && this.master !== null;
  }
}
