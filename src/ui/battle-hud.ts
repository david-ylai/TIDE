import type { BattleState, Phase } from "../app/game-types";
import { getHero } from "../data/heroes";

export function renderBattleHud(battle: BattleState, phase: Phase): string {
  const stats = battle.battleStatistics;
  const hero = battle.hero;
  const heroData = hero ? getHero(hero.heroId) : null;
  const heroHealth = hero ? `${Math.ceil(hero.hp)} / ${hero.maxHp}` : "未上陣";
  const skillStatus = hero?.alive
    ? hero.skillCooldownRemaining > 0
      ? `${hero.skillCooldownRemaining.toFixed(1)} 秒`
      : "可使用"
    : "英雄倒地";
  return `
    <span data-hud="player">我方 ${stats.alivePlayerSoldiers}</span>
    <span data-hud="enemy">敵方 ${stats.aliveEnemySoldiers}</span>
    <span data-hud="hero">${heroData?.name ?? "英雄"} ${heroHealth}</span>
    <span data-hud="skill">${heroData?.activeSkill.name ?? "技能"}：${skillStatus}</span>
    <span data-hud="speed">${battle.speed}x</span>
    <span data-hud="phase">${phase === "PAUSED" ? "已暫停" : "戰鬥中"}</span>
  `;
}

export function updateBattleHud(root: HTMLElement, battle: BattleState, phase: Phase): void {
  const stats = battle.battleStatistics;
  setText(root, "player", `我方 ${stats.alivePlayerSoldiers}`);
  setText(root, "enemy", `敵方 ${stats.aliveEnemySoldiers}`);
  setText(root, "speed", `${battle.speed}x`);
  setText(root, "phase", phase === "PAUSED" ? "已暫停" : "戰鬥中");
  if (battle.hero) {
    const data = getHero(battle.hero.heroId);
    setText(root, "hero", `${data?.name ?? "英雄"} ${Math.ceil(battle.hero.hp)} / ${battle.hero.maxHp}`);
    setText(
      root,
      "skill",
      `${data?.activeSkill.name ?? "技能"}：${battle.hero.alive ? (battle.hero.skillCooldownRemaining > 0 ? `${battle.hero.skillCooldownRemaining.toFixed(1)} 秒` : "可使用") : "英雄倒地"}`
    );
  }
  const skillButton = root.querySelector<HTMLButtonElement>("[data-action='skill']");
  if (skillButton) {
    const unavailable = !battle.hero?.alive || battle.hero.skillCooldownRemaining > 0 || phase === "PAUSED";
    skillButton.disabled = unavailable;
    skillButton.textContent = battle.hero?.skillCooldownRemaining
      ? `技能冷卻 ${battle.hero.skillCooldownRemaining.toFixed(1)} 秒`
      : "施放英雄技能 Q";
  }
}

function setText(root: HTMLElement, key: string, value: string): void {
  const element = root.querySelector<HTMLElement>(`[data-hud='${key}']`);
  if (element) element.textContent = value;
}
