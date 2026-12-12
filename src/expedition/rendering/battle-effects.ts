import type { BattleView } from "../model";
import { presentationRules as P, effectPriority } from "../data/presentation";
import { PresentationCursor } from "../../battle-core/presentation-cursor";
import { ParticlePool } from "./particles";
import { TraumaShake } from "./shake";
import { feelRules as F } from "../data/feel-rules";
import type { SkillPresentationFrame } from "../app/skill-presentation";
import { arrowArcHeightFor } from "../../battle-core/arrow-trajectory";
import { highlandNavigationRules as H } from "../data/highlands";

export interface PresentationOptions {
  attackTickSeconds?: number;
  elapsed?: number;
  paused?: boolean;
  shake?: boolean;
  reducedMotion?: boolean;
  damageNumbers?: boolean;
  feedback?: SkillPresentationFrame;
  finished?: boolean;
}
export class BattleEffects {
  private readonly cursor = new PresentationCursor();
  readonly particles = new ParticlePool();
  readonly shake = new TraumaShake();
  private session = "";
  private glow?: HTMLCanvasElement;
  private finishAge = 0;
  update(
    battle: BattleView,
    options: PresentationOptions,
  ): { x: number; y: number } {
    if (this.session !== battle.sessionId) {
      this.session = battle.sessionId;
      this.particles.reset();
      this.shake.reset();
      this.finishAge = 0;
    }
    const elapsed = Math.min(0.1, Math.max(0, options.elapsed ?? 0));
    if (!options.paused) this.particles.update(elapsed);
    if (options.finished && !options.paused) this.finishAge += elapsed;
    const fresh = this.cursor.consume(battle.sessionId, battle.combat.events);
    if (!options.paused) {
      let trauma = options.feedback?.trauma ?? 0;
      for (const event of fresh) {
        this.particles.burst(event);
        // charge amount is HP damage, not hit count; the exact count arrives via gameplay feedback.
        const value =
          event.kind === "charge"
            ? F.chargeTraumaBase
            : event.kind === "slash"
              ? F.warriorTrauma
              : event.kind === "spell"
                ? F.mageTrauma
                : event.kind === "skill" || event.kind === "volley"
                  ? F.skillHitTrauma
                  : 0;
        trauma = Math.max(trauma, value);
      }
      this.shake.add(trauma);
    }
    return this.shake.update(
      elapsed,
      options.paused,
      options.shake !== false && options.reducedMotion !== true,
    );
  }
  drawImpacts(
    ctx: CanvasRenderingContext2D,
    battle: BattleView,
    options: PresentationOptions = {},
  ): void {
    if (options.finished) return;
    const time = battle.time;
    const impacts = battle.combat.impacts;
    const chosen = [
      ...impacts.filter((i) => i.skill),
      ...impacts.filter((i) => !i.skill).slice(0, P.projectileLimit),
    ];
    const previewed = new Set<number>();
    for (const impact of chosen) {
      const launch = impact.launchAt ?? impact.created;
      const progress = Math.max(
        0,
        Math.min(1, (time - launch) / (impact.at - launch || 1)),
      );
      const arrow = impact.kind === "arrow" || impact.kind === "volley";
      if (arrow && time >= launch) {
        const x = impact.skill
          ? impact.x
          : impact.originX + (impact.x - impact.originX) * progress;
        // Skill arrows are a visible descending rain, ordinary arrows preserve their actual path.
        const y = impact.skill
          ? impact.y - (1 - progress) * 150
          : impact.originY +
            (impact.y - impact.originY) * progress -
            4 *
              progress *
              (1 - progress) *
              arrowArcHeightFor({ x: impact.originX, y: impact.originY }, impact, H) *
              H.heightPixels;
        const angle = impact.skill
          ? Math.PI / 2
          : Math.atan2(impact.y - impact.originY, impact.x - impact.originX);
        ctx.strokeStyle = impact.team === 0 ? "#fff2ae" : "#eca59b";
        ctx.lineWidth = impact.skill || impact.piercing ? 2.5 : 1.2;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(
          x - Math.cos(angle) * (impact.skill ? 24 : 13),
          y - Math.sin(angle) * (impact.skill ? 24 : 13),
        );
        ctx.stroke();
      }
      if (impact.kind === "arrow") continue;
      if (impact.castId !== undefined && previewed.has(impact.castId)) continue;
      if (impact.castId !== undefined) previewed.add(impact.castId);
      const radius = impact.telegraphRadius ?? impact.radius;
      ctx.strokeStyle =
        impact.kind === "spell"
          ? "#be99ff"
          : impact.kind === "volley"
            ? "#efd16f"
            : "#ffffff99";
      ctx.lineWidth = 1.8;
      ctx.setLineDash(impact.kind === "volley" ? [5, 6] : []);
      ctx.beginPath();
      ctx.arc(impact.x, impact.y, radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      if (impact.kind === "spell") {
        ctx.fillStyle = "#bba0ff33";
        ctx.fill();
        ctx.beginPath();
        ctx.arc(
          impact.x,
          impact.y,
          radius * 0.65,
          options.reducedMotion ? 0 : time,
          (options.reducedMotion ? 0 : time) + Math.PI * 1.6,
        );
        ctx.stroke();
      }
      if (impact.skill && time < launch && !options.reducedMotion) {
        ctx.globalAlpha = 0.2 + 0.14 * (1 + Math.sin(time * 13));
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(impact.x, impact.y, radius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
      if (impact.kind === "slash") {
        const windup = Math.min(
          1,
          (time - impact.created) / (launch - impact.created || 1),
        );
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(
          impact.x,
          impact.y,
          radius * 0.85,
          -Math.PI / 2,
          -Math.PI / 2 + Math.max(0.05, windup * Math.PI),
        );
        ctx.stroke();
      }
    }
  }
  drawEvents(
    ctx: CanvasRenderingContext2D,
    battle: BattleView,
    options: PresentationOptions = {},
  ): void {
    this.particles.draw(ctx);
    let numbers = 0;
    for (const event of battle.combat.events) {
      const important = effectPriority[event.kind] >= 2;
      const age = battle.time - event.at + this.finishAge;
      const expandingRing =
        event.kind === "slash" ||
        event.kind === "charge" ||
        event.kind === "brace";
      const phase = Math.min(
        1,
        Math.max(
          0,
          age /
            (expandingRing
              ? F.impactRingSeconds
              : important
                ? P.importantSeconds
                : P.normalSeconds),
        ),
      );
      if (phase >= 1) continue;
      ctx.globalAlpha = 1 - phase;
      ctx.strokeStyle =
        event.kind === "brace" || event.kind === "block"
          ? "#f6d885"
          : event.kind === "spell"
            ? "#be98ff"
            : "#fffbea";
      ctx.fillStyle = ctx.strokeStyle;
      ctx.lineWidth = important ? 2.5 : 1.3;
      ctx.beginPath();
      if (["slash", "spell", "skill"].includes(event.kind)) {
        if (event.kind === "spell")
          this.drawGlow(ctx, event.x, event.y, event.amount, 1 - phase);
        ctx.arc(
          event.x,
          event.y,
          event.amount * (options.reducedMotion ? 1 : 0.4 + phase * 0.6),
          0,
          Math.PI * 2,
        );
        if (event.kind === "slash") {
          ctx.arc(
            event.x,
            event.y,
            event.amount * (options.reducedMotion ? 0.95 : 0.25 + phase * 0.7),
            0,
            Math.PI * 2,
          );
          for (let i = 0; i < 8; i++) {
            const angle = (i * Math.PI) / 4 + 0.2;
            ctx.moveTo(
              event.x + Math.cos(angle) * event.amount * 0.25,
              event.y + Math.sin(angle) * event.amount * 0.25,
            );
            ctx.lineTo(
              event.x + Math.cos(angle) * event.amount * 0.9,
              event.y + Math.sin(angle) * event.amount * 0.9,
            );
          }
          ctx.moveTo(
            event.x - event.amount * 0.7,
            event.y + event.amount * 0.5,
          );
          ctx.lineTo(
            event.x + event.amount * 0.7,
            event.y - event.amount * 0.5,
          );
        }
      } else if (event.kind === "charge" || event.kind === "brace") {
        const ringPhase = Math.min(1, Math.max(0, age / F.impactRingSeconds));
        const size = options.reducedMotion
          ? F.impactRingEnd
          : F.impactRingStart +
            ringPhase * (F.impactRingEnd - F.impactRingStart);
        ctx.arc(event.x, event.y, size, 0, Math.PI * 2);
        ctx.moveTo(event.x - size, event.y - size);
        ctx.lineTo(event.x + size, event.y + size);
        ctx.moveTo(event.x + size, event.y - size);
        ctx.lineTo(event.x - size, event.y + size);
      } else if (
        event.kind === "block" &&
        battle.time - event.at < F.sparkSeconds
      ) {
        ctx.arc(event.x, event.y, 5 + phase * 12, 0, Math.PI * 2);
      }
      ctx.stroke();
      if (
        (event.kind === "charge" ||
          (options.damageNumbers === true &&
            (event.kind === "hit" || event.kind === "block"))) &&
        numbers++ < P.numberLimit
      ) {
        ctx.font = "bold 10px system-ui";
        ctx.textAlign = "center";
        ctx.fillText(
          String(Math.ceil(event.amount)),
          event.x,
          event.y - 12 - phase * 14,
        );
      }
    }
    if (options.feedback) {
      ctx.font = "bold 12px system-ui";
      ctx.textAlign = "center";
      ctx.fillStyle = "#fff1bd";
      for (const label of options.feedback.labels) {
        const progress = Math.min(
          1,
          (options.feedback.labelClock - label.at) / F.labelsSeconds,
        );
        ctx.globalAlpha = 1 - progress;
        ctx.fillText(
          `-${Math.ceil(label.amount)}`,
          label.x,
          label.y - 18 - progress * 18,
        );
      }
    }
    ctx.globalAlpha = 1;
  }
  private drawGlow(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    radius: number,
    alpha: number,
  ): void {
    if (!this.glow) {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 160;
      const source = canvas.getContext("2d");
      const gradient = source?.createRadialGradient(80, 80, 0, 80, 80, 80);
      if (!source || !gradient?.addColorStop) return;
      gradient.addColorStop(0, "#f5eaffcc");
      gradient.addColorStop(0.35, "#b092f977");
      gradient.addColorStop(1, "#b092f900");
      source.fillStyle = gradient;
      source.fillRect(0, 0, 160, 160);
      this.glow = canvas;
    }
    ctx.globalAlpha = alpha;
    ctx.drawImage(this.glow, x - radius, y - radius, radius * 2, radius * 2);
  }
}
