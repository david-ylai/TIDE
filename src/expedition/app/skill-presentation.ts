import type { BattleEvents, GameplayEvent } from "../battle/events";
import type { HeroKind } from "../model";
import { skillKillBanner } from "../ui/skill-feedback";
import { feelRules as F } from "../data/feel-rules";
import type { AudioSignal } from "./audio-cues";

interface CastDisplay {
  id: number;
  hero: HeroKind;
  hits: number;
  kills: number;
  x: number;
  y: number;
  lastAt: number;
}
export interface DamageLabel {
  readonly x: number;
  readonly y: number;
  readonly amount: number;
  readonly at: number;
}
export interface SkillPresentationFrame {
  readonly banner: string;
  readonly ready: boolean;
  readonly readyPulse: boolean;
  readonly flashAlpha: number;
  readonly trauma: number;
  readonly labels: readonly DamageLabel[];
  readonly labelClock: number;
}
// Session-owned cosmetics: facts in, bounded read-only display out; never writes battle state.
export class SkillPresentation {
  private unsubscribe?: () => void;
  private heroId = -1;
  private session = "";
  private sequence = 0;
  private clock = 0;
  private latest: CastDisplay | null = null;
  private firstHitCast = -1;
  private flashAt = -10;
  private nextFlashAt = 0;
  private slowUntil = 0;
  private readyUntil = 0;
  private notifiedReadyAt = -1;
  private trauma = 0;
  private signals: AudioSignal[] = [];
  private readonly labels: DamageLabel[] = [];
  private motionReduced = false;
  private speed = 1;
  attach(
    events: Pick<BattleEvents, "subscribe" | "sessionId">,
    heroId: number,
  ): void {
    if (this.session === events.sessionId) return;
    this.unsubscribe?.();
    this.session = events.sessionId;
    this.heroId = heroId;
    this.sequence = 0;
    this.clock = 0;
    this.latest = null;
    this.firstHitCast = -1;
    this.flashAt = -10;
    this.nextFlashAt = 0;
    this.slowUntil = 0;
    this.readyUntil = 0;
    this.notifiedReadyAt = -1;
    this.labels.length = 0;
    this.signals.length = 0;
    this.trauma = 0;
    this.unsubscribe = events.subscribe(this.consume);
  }
  private readonly consume = (event: GameplayEvent): void => {
    if (event.sessionId !== this.session || event.sequence <= this.sequence)
      return;
    this.sequence = event.sequence;
    if (event.type === "skillCast") {
      this.latest = {
        id: event.castId,
        hero: event.skill,
        hits: 0,
        kills: 0,
        x: event.position.x,
        y: event.position.y,
        lastAt: -10,
      };
      this.trauma = Math.max(this.trauma, F.skillCastTrauma);
      if (event.skill === "mage") this.signals.push({ kind: "mageCharge" });
      if (event.skill === "ranger") this.signals.push({ kind: "ranger" });
    }
    if (event.type === "skillHit") {
      if (this.latest?.id !== event.castId)
        this.latest = {
          id: event.castId,
          hero: event.skill,
          hits: 0,
          kills: 0,
          x: event.position.x,
          y: event.position.y,
          lastAt: this.clock,
        };
      const cast = this.latest!;
      cast.hits++;
      cast.kills += Number(event.killed);
      cast.lastAt = this.clock;
      if (this.firstHitCast !== event.castId) {
        this.firstHitCast = event.castId;
        this.trauma = Math.max(this.trauma, F.skillHitTrauma);
        if (!this.motionReduced && this.clock >= this.nextFlashAt) {
          this.flashAt = this.clock;
          this.nextFlashAt = this.clock + F.flashInterval;
        }
        if (!this.motionReduced && this.speed === 1)
          this.slowUntil = this.clock + F.slowSeconds;
      }
    }
    if (event.type === "chargeImpact") {
      this.trauma = Math.max(
        this.trauma,
        Math.min(
          F.chargeTraumaCap,
          F.chargeTraumaBase + F.chargeTraumaPerTarget * event.amount,
        ),
      );
      this.signals.push({
        kind: "charge",
        strength: Math.min(1, Math.log2(1 + event.amount) / Math.log2(41)),
      });
    }
    if (
      event.type === "damage" &&
      event.targetId === this.heroId &&
      event.amount > 0
    ) {
      this.labels.push(
        Object.freeze({
          x: event.position.x,
          y: event.position.y,
          amount: event.amount,
          at: this.clock,
        }),
      );
      if (this.labels.length > F.labelsLimit) this.labels.shift();
    }
    if (event.type === "death" && event.hero && event.targetId === this.heroId)
      this.trauma = Math.max(this.trauma, F.heroDeathTrauma);
    if (this.signals.length > 16)
      this.signals.splice(0, this.signals.length - 16);
  };
  advance(
    elapsed: number,
    paused: boolean,
    reducedMotion: boolean,
    speed: number,
  ): void {
    this.motionReduced = reducedMotion;
    this.speed = speed;
    if (!paused) this.clock += Math.max(0, Math.min(0.25, elapsed));
    if (reducedMotion || speed !== 1) this.slowUntil = 0;
    while (
      this.labels.length &&
      this.clock - this.labels[0].at > F.labelsSeconds
    )
      this.labels.shift();
  }
  timeScale(paused = false): number {
    return !paused &&
      !this.motionReduced &&
      this.speed === 1 &&
      this.clock < this.slowUntil
      ? F.slowScale
      : 1;
  }
  frame(
    time: number,
    readyAt: number,
    heroAlive: boolean,
    active: boolean,
  ): SkillPresentationFrame {
    const ready = heroAlive && readyAt <= time;
    if (active && ready && readyAt > 0 && this.notifiedReadyAt !== readyAt) {
      this.notifiedReadyAt = readyAt;
      this.readyUntil = this.clock + F.readyPulseSeconds;
      this.signals.push({ kind: "ready", strength: 0.35 });
    }
    const cast = this.latest;
    const banner =
      cast &&
      this.clock - cast.lastAt >= F.skillGatherSeconds &&
      this.clock - cast.lastAt < F.bannerSeconds
        ? skillKillBanner(cast.hero, cast.kills)
        : "";
    const flashAlpha =
      !this.motionReduced &&
      this.clock - this.flashAt >= 0 &&
      this.clock - this.flashAt < F.flashSeconds
        ? F.flashAlpha * (1 - (this.clock - this.flashAt) / F.flashSeconds)
        : 0;
    const trauma = this.motionReduced ? 0 : this.trauma;
    this.trauma = 0;
    return Object.freeze({
      banner,
      ready,
      readyPulse: !this.motionReduced && active && this.clock < this.readyUntil,
      flashAlpha,
      trauma,
      labels: Object.freeze([...this.labels]),
      labelClock: this.clock,
    });
  }
  drainAudioSignals(): AudioSignal[] {
    const result = this.signals;
    this.signals = [];
    return result;
  }
  dispose(): void {
    this.unsubscribe?.();
    this.unsubscribe = undefined;
    this.labels.length = 0;
    this.signals.length = 0;
  }
}
