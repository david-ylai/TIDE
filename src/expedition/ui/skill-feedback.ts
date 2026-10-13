import type { HeroKind, SkillStatus, SkillReport } from "../model";
import { heroes } from "../data/balance";
export const feedbackSelectors = {
  control: (name: string) => `[data-feedback="${name}"]`,
  readyClass: "tf-ready-pulse",
} as const;
export function skillKillBanner(hero: HeroKind, kills: number): string {
  return `${heroes[hero].skill}！擊倒 ${kills}`;
}

export const skillFeedback: Record<SkillStatus, string> = {
  cast: "已施放",
  cooldown: "技能冷卻中",
  noTarget: "範圍內無目標",
  wounded: "英雄負傷，無法施放",
  controlled: "英雄受阻，請稍候",
  finished: "戰鬥已結束",
  paused: "已暫停，請先繼續戰鬥",
};
export function skillSummary(report: SkillReport, hero: HeroKind): string {
  const last = report.last;
  return last
    ? `${heroes[hero].skill} · 命中 ${last.hits} · 擊倒 ${last.kills} · 傷害 ${Math.round(last.damage)}`
    : "";
}
export function feedbackButtons(trial = false): string {
  const attribute = trial ? "data-trial-action" : "data-action";
  return `<span class="tf-feedback-controls"><button type="button" ${attribute}="shake" data-feedback="shake" title="切換畫面震動" aria-label="畫面震動" aria-pressed="true"><i data-lucide="activity"></i></button><button type="button" ${attribute}="sound" data-feedback="sound" title="切換戰鬥音效" aria-label="戰鬥音效" aria-pressed="true"><i data-lucide="volume-2"></i></button><button type="button" ${attribute}="damage-numbers" data-feedback="damage-numbers" title="切換一般傷害數字" aria-label="傷害數字" aria-pressed="false"><i data-lucide="hash"></i></button></span>`;
}
