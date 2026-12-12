import {
  expeditionUnitVisuals,
  expeditionHeroVisuals,
} from "../../data/unit-visuals";
import { SpriteAtlas } from "../../rendering/sprite-atlas";
import { SpriteUnitRenderer } from "../../rendering/sprite-unit-renderer";
import { drawPixelUnit } from "./pixel-unit";
import type {
  UnitAnimationState,
  UnitLod,
} from "../../rendering/unit-visual-definition";
import type { SoldierVisualView, Team, UnitKind, HeroKind } from "../model";
import { feelRules as F } from "../data/feel-rules";
import { expeditionBalance as B } from "../data/balance";

const visuals = [...expeditionUnitVisuals, ...expeditionHeroVisuals];

export function timedAttackPose(elapsed: number, windup: number, interval: number, step: number): number | undefined {
  const impact = Math.max(step, Math.ceil(windup / step - 1e-9) * step);
  const recovery = Math.min(.16, Math.max(step, interval - impact));
  if (elapsed < 0 || elapsed > impact + recovery + 1e-9) return undefined;
  if (elapsed + 1e-9 < impact) return .5 * elapsed / impact;
  return Math.min(1, .5 + .5 * (elapsed - impact) / recovery);
}

export class UnitFrameCache {
  private readonly atlas = new SpriteAtlas(visuals);
  private readonly sprite = new SpriteUnitRenderer(this.atlas);
  private readonly frames = new Map<string, HTMLCanvasElement>();
  readonly ready: Promise<void>;
  constructor() {
    this.ready = this.atlas
      .loadAll()
      .then(() => {
        this.frames.clear();
      })
      .catch(() => {
        this.frames.clear();
      });
  }
  get(
    kind: UnitKind | HeroKind,
    team: Team,
    state: UnitAnimationState,
    lod: UnitLod,
    phase: number,
    heading = 0,
    tier = 3,
    leader = false,
  ): HTMLCanvasElement {
    const side = team === 0 ? "player" : "enemy";
    const asset = this.atlas.getSprite(kind, lod, side);
    const frame =
      !asset && (state === "idle" || state === "hit")
        ? 0
        : !asset && state === "walk"
          ? phase < 0.5
            ? 0
            : 4
          : Math.min(7, Math.floor(Math.max(0, phase) * 8));
    const direction = ((Math.round(heading / (Math.PI / 4)) % 8) + 8) % 8;
    const key = `${kind}:${team}:${state}:${lod}:${frame}:${direction}:${tier}:${leader}`;
    const cached = this.frames.get(key);
    if (cached) return cached;
    const visual = visuals.find((v) => v.troopTypeId === kind)!;
    const canvas = document.createElement("canvas");
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext("2d")!;
    const animation = asset?.asset.animations[state];
    const seconds = animation
      ? ((frame / 8) * animation.frameCount) / animation.fps
      : frame / 8;
    if (
      !this.sprite.render(
        ctx,
        visual,
        32,
        32,
        side,
        state,
        lod,
        seconds,
        (direction * Math.PI) / 4,
      )
    ) {
      drawPixelUnit(
        ctx,
        visual,
        side,
        state,
        lod,
        frame / 8,
        (direction * Math.PI) / 4,
        tier,
        leader,
      );
    }
    if (state === "hit") {
      ctx.globalCompositeOperation = "source-atop";
      ctx.globalAlpha = F.hitTint;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, 64, 64);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
    }
    if (this.frames.size >= F.maxUnitFrames)
      this.frames.delete(this.frames.keys().next().value!);
    this.frames.set(key, canvas);
    return canvas;
  }
  draw(
    ctx: CanvasRenderingContext2D,
    unit: SoldierVisualView,
    time: number,
    lod: UnitLod,
    heroKind: HeroKind = "warrior",
    attackTickSeconds?: number,
  ): void {
    const dead = unit.hp <= 0;
    const attackPhase = time - unit.attackStarted;
    const windup = Math.max(
      unit.stats.windup,
      (unit.castUntil ?? 0) - unit.attackStarted,
    );
    const synced = attackTickSeconds === undefined ? undefined :
      timedAttackPose(attackPhase, windup, unit.stats.interval, attackTickSeconds);
    const state: UnitAnimationState = dead
      ? "death"
      : time < unit.hitUntil
        ? "hit"
        : unit.attackStarted >= 0 && (attackTickSeconds === undefined ? attackPhase <= windup + 0.16 : synced !== undefined)
          ? "attack"
          : unit.moving
            ? "walk"
            : "idle";
    const phase =
      state === "attack"
        ? synced ?? attackPhase / (windup + 0.16)
        : dead
          ? Math.min(0.85, (time - unit.deathAt) / 0.6)
          : ((state === "walk" && unit.walkDistance !== undefined ? unit.walkDistance / (unit.stats.radius * 5.5)
            : time * 1.8) + unit.id * 0.137) % 1;
    ctx.save();
    const sinceHit = B.hitFlashSeconds - (unit.hitUntil - time);
    const recoil =
      !dead && state === "hit" && sinceHit >= 0 && sinceHit < F.hitRecoilSeconds
        ? F.hitRecoilPixels * (1 - sinceHit / F.hitRecoilSeconds)
        : 0;
    ctx.translate(
      unit.x - Math.cos(unit.heading) * recoil,
      unit.y - Math.sin(unit.heading) * recoil,
    );
    if (unit.hero) ctx.scale(1.3, 1.3);
    else if (unit.leader) ctx.scale(1.22, 1.22);
    if (dead)
      ctx.globalAlpha = Math.max(0.12, 0.7 - (time - unit.deathAt) / 30);
    ctx.drawImage(
      this.get(
        unit.hero ? heroKind : unit.kind,
        unit.team,
        state,
        lod,
        phase,
        unit.heading,
        unit.visualTier ?? 3,
        unit.leader ?? false,
      ),
      -32,
      -32,
    );
    ctx.restore();
  }
}
