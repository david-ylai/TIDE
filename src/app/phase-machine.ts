import type { Phase } from "./game-types";
import type { Logger } from "../infrastructure/logger";

const transitions: Record<Phase, Phase[]> = {
  BOOT: ["MAIN_MENU"],
  MAIN_MENU: ["HERO_SELECT", "CAMPAIGN"],
  HERO_SELECT: ["CAMPAIGN"],
  CAMPAIGN: ["STAGE_INTEL", "HERO_SELECT", "RECRUITMENT", "MAIN_MENU"],
  STAGE_INTEL: ["PREPARATION", "CAMPAIGN"],
  PREPARATION: ["BATTLE", "CAMPAIGN", "MAIN_MENU"],
  BATTLE: ["PAUSED", "RESULT", "GAME_OVER"],
  PAUSED: ["BATTLE", "RESULT", "GAME_OVER"],
  RESULT: ["BATTLE", "RECRUITMENT", "CHAPTER_COMPLETE", "CAMPAIGN", "MAIN_MENU", "GAME_OVER"],
  RECRUITMENT: ["CAMPAIGN", "STAGE_INTEL", "CHAPTER_COMPLETE", "MAIN_MENU"],
  CHAPTER_COMPLETE: ["CAMPAIGN", "MAIN_MENU"],
  GAME_OVER: ["MAIN_MENU", "BATTLE"]
};

export class PhaseMachine {
  private phase: Phase = "BOOT";

  constructor(private readonly logger: Logger) {}

  current(): Phase {
    return this.phase;
  }

  canTransition(to: Phase): boolean {
    return transitions[this.phase].includes(to);
  }

  transition(to: Phase): boolean {
    if (!this.canTransition(to)) {
      this.logger.warn("PHASE_INVALID", `非法階段轉換：${this.phase} → ${to}`, { from: this.phase, to });
      return false;
    }
    this.logger.info("PHASE_TRANSITION", `${this.phase} → ${to}`);
    this.phase = to;
    return true;
  }

  forceForBoot(to: Phase): void {
    this.logger.info("PHASE_BOOT", `啟動階段設定為 ${to}`);
    this.phase = to;
  }

  forceForDebug(to: Phase): void {
    this.logger.info("PHASE_DEBUG", `審核模式切換為 ${to}`);
    this.phase = to;
  }
}
