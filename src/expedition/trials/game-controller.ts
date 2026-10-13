import { BattleEngine } from "../battle/engine";
import { BattleRenderer } from "../rendering/renderer";
import {
  renderTrialView,
  readTrialAction,
  trialSelectors,
  updateTrialHud,
} from "../ui/trials-view";
import { TrialSession } from "./session";
import { trialSetup, type TrialOptions } from "./setup";
import { BattleAudio } from "../app/battle-audio";
import { presentationRules as P } from "../data/presentation";
import { BattleEffects } from "../rendering/battle-effects";
import { SkillPresentation } from "../app/skill-presentation";
import { feedbackSelectors } from "../ui/skill-feedback";

// Isolated GameController: UI actions never touch engine/campaign state directly.
export class GameController {
  private readonly session: TrialSession;
  private renderer!: BattleRenderer;
  private preview: BattleEngine;
  private frameHandle = 0;
  private lastTime = 0;
  private lastHud = 0;
  private feedbackUntil = 0;
  private readonly audio = new BattleAudio();
  private readonly effects = new BattleEffects();
  private readonly skillPresentation = new SkillPresentation();
  private readonly reducedMotion = Boolean(
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches,
  );
  private shake = true;
  private damageNumbers = false;
  constructor(
    private readonly root: HTMLElement,
    options: TrialOptions,
  ) {
    this.session = new TrialSession(options);
    this.preview = new BattleEngine(
      trialSetup("A", options.hero, options.seed, options),
    );
    root.addEventListener("click", this.handleClick);
    document.addEventListener("visibilitychange", this.onVisibility);
  }
  start(): void {
    this.show();
    this.frameHandle = requestAnimationFrame(this.frame);
  }
  dispose(): void {
    this.audio.dispose();
    this.skillPresentation.dispose();
    cancelAnimationFrame(this.frameHandle);
    this.root.removeEventListener("click", this.handleClick);
    document.removeEventListener("visibilitychange", this.onVisibility);
  }
  get diagnostics() {
    return {
      ...this.session.snapshot(),
      audit: { ...this.renderer.audit },
      audio: this.audio.diagnostics,
      presentation: {
        particles: this.effects.particles.activeCount,
        reducedMotion: this.reducedMotion,
        damageNumbers: this.damageNumbers,
      },
    };
  }
  private readonly handleClick = (event: MouseEvent): void => {
    const button = (event.target as Element).closest<HTMLButtonElement>(
      trialSelectors.action,
    );
    if (!button || button.disabled) return;
    this.audio.unlock();
    if (
      button.dataset.trialAction === "shake" ||
      button.dataset.trialAction === "sound" ||
      button.dataset.trialAction === "damage-numbers"
    ) {
      if (button.dataset.trialAction === "shake") this.shake = !this.shake;
      else if (button.dataset.trialAction === "sound") this.audio.toggle();
      else this.damageNumbers = !this.damageNumbers;
      this.feedbackSettings();
      return;
    }
    const action = readTrialAction(button);
    if (!action) return;
    this.session.dispatch(action);
    if (action.type === "skill")
      this.feedbackUntil = performance.now() + P.feedbackSeconds * 1000;
    if (["choose", "hero", "loadout", "menu", "replay"].includes(action.type)) {
      if (!this.session.engine)
        this.preview = new BattleEngine(
          trialSetup(
            "A",
            this.session.options.hero,
            this.session.options.seed,
            this.session.options,
          ),
        );
      this.lastTime = 0;
      this.show();
    } else
      updateTrialHud(
        this.root,
        this.session,
        performance.now() < this.feedbackUntil,
      );
  };
  private readonly onVisibility = (): void => {
    this.audio.setVisibility(document.hidden);
    if (document.hidden && this.session.engine && !this.session.paused)
      this.session.dispatch({ type: "pause" });
    this.lastTime = 0;
  };
  private show(): void {
    const engine = this.session.engine ?? this.preview;
    this.skillPresentation.attach(engine.events, engine.hero.id);
    this.renderer = new BattleRenderer(
      renderTrialView(this.root, this.session),
      this.effects,
    );
    this.renderer.render(
      (this.session.engine ?? this.preview).view,
      !this.session.engine,
      undefined,
      {
        shake: this.shake,
        reducedMotion: this.reducedMotion,
        damageNumbers: this.damageNumbers,
      },
    );
    updateTrialHud(this.root, this.session, false);
    this.feedbackSettings();
  }
  private feedbackSettings(): void {
    for (const [key, enabled] of [
      ["shake", this.shake],
      ["sound", this.audio.enabled],
      ["damage-numbers", this.damageNumbers],
    ] as const)
      this.root
        .querySelector(feedbackSelectors.control(key))
        ?.setAttribute("aria-pressed", String(enabled));
  }
  private readonly frame = (now: number): void => {
    const elapsed = this.lastTime ? (now - this.lastTime) / 1000 : 0;
    this.lastTime = now;
    const engine = this.session.engine ?? this.preview;
    const presentationPaused = document.hidden || this.session.paused;
    this.skillPresentation.advance(
      elapsed,
      presentationPaused,
      this.reducedMotion,
      this.session.clock.speed,
    );
    this.session.advance(
      elapsed * this.skillPresentation.timeScale(presentationPaused),
    );
    this.audio.consume(
      (this.session.engine ?? this.preview).view,
      this.session.paused ||
        !this.session.engine ||
        Boolean(this.session.engine.result),
      this.session.clock.speed,
      {
        active: Boolean(this.session.engine),
        result: engine.result
          ? engine.result.victory
            ? "victory"
            : "defeat"
          : null,
        signals: this.skillPresentation.drainAudioSignals(),
      },
    );
    const feedback = this.skillPresentation.frame(
      engine.time,
      engine.combat.skillReadyAt,
      engine.hero.hp > 0,
      Boolean(this.session.engine) && !presentationPaused && !engine.result,
    );
    this.root
      .querySelector(trialSelectors.skill)
      ?.classList.toggle(
        feedbackSelectors.readyClass,
        feedback.readyPulse && !this.reducedMotion && !presentationPaused,
      );
    this.renderer.render(
      (this.session.engine ?? this.preview).view,
      !this.session.engine,
      undefined,
      {
        elapsed,
        paused: presentationPaused,
        shake: this.shake,
        reducedMotion: this.reducedMotion,
        damageNumbers: this.damageNumbers,
        feedback,
        finished: Boolean(engine.result),
      },
    );
    if (now - this.lastHud > 120) {
      updateTrialHud(this.root, this.session, now < this.feedbackUntil);
      if (feedback.banner) {
        const banner = this.root.querySelector(
          trialSelectors.bind("skill-result"),
        );
        if (banner) banner.textContent = feedback.banner;
      }
      this.lastHud = now;
    }
    this.frameHandle = requestAnimationFrame(this.frame);
  };
}
