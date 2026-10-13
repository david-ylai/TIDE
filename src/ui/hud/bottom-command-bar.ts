import type { BattleState, Phase } from "../../app/game-types";
import { formations } from "../../data/formations";
import { getHero } from "../../data/heroes";

export function renderBottomCommandBar(battle: BattleState, phase: Phase, formationId: string): string {
  const hero = battle.hero;
  const heroData = hero ? getHero(hero.heroId) : null;
  const cooldownRatio = heroData && hero ? Math.min(1, hero.skillCooldownRemaining / heroData.activeSkill.cooldown) : 1;
  const formation = formations.find(item => item.id === formationId) ?? formations[0];
  const switchableFormations = formations.filter(item =>
    item.id === "standard" || item.id === "shieldwall" || item.id === "protect"
  );
  return `
    <footer class="bottom-command-bar">
      <div class="hero-command ${hero?.alive ? "" : "down"}">
        <span class="mini-hero-portrait role-${hero?.roleType ?? "melee"}"></span>
        <div><strong>${heroData?.name ?? "英雄"}</strong><i><b data-hero-hp style="width:${hero ? hero.hp / hero.maxHp * 100 : 0}%"></b></i><small data-hud="hero-hp">${hero?.alive ? `${Math.ceil(hero.hp)} / ${hero.maxHp}` : "倒地"}</small></div>
      </div>
      <button class="hero-skill-button" data-action="skill" ${!hero?.alive || hero.skillCooldownRemaining > 0 || phase === "PAUSED" ? "disabled" : ""} style="--cooldown:${cooldownRatio}">
        <span>${heroData?.activeSkill.name ?? "英雄技能"}</span><b data-hud="skill-state">${hero?.alive ? (hero.skillCooldownRemaining > 0 ? `${hero.skillCooldownRemaining.toFixed(1)}s` : "READY") : "DOWN"}</b>
      </button>
      <div class="battle-formation-switcher" aria-label="戰鬥陣型切換">
        <span>陣型：<strong>${formation.name}</strong></span>
        <div>${switchableFormations.map(item => `
          <button
            class="${item.id === formation.id ? "active" : ""}"
            data-formation="${item.id}"
            aria-pressed="${item.id === formation.id}"
            title="${item.name}：${item.description}"
          >${shortFormationName(item.id)}</button>
        `).join("")}</div>
      </div>
      <button class="icon-command" data-action="camera-reset" title="重置鏡頭"><span>◎</span><b>鏡頭</b></button>
    </footer>
  `;
}

export function updateBottomCommandBar(root: HTMLElement, battle: BattleState, phase: Phase): void {
  const hero = battle.hero;
  const data = hero ? getHero(hero.heroId) : null;
  const hp = root.querySelector<HTMLElement>("[data-hero-hp]");
  if (hp) hp.style.width = `${hero ? Math.max(0, hero.hp / hero.maxHp * 100) : 0}%`;
  setText(root, "hero-hp", hero?.alive ? `${Math.ceil(hero.hp)} / ${hero.maxHp}` : "倒地");
  setText(root, "skill-state", hero?.alive ? (hero.skillCooldownRemaining > 0 ? `${hero.skillCooldownRemaining.toFixed(1)}s` : "READY") : "DOWN");
  const button = root.querySelector<HTMLButtonElement>("[data-action='skill']");
  if (button) {
    button.disabled = !hero?.alive || hero.skillCooldownRemaining > 0 || phase === "PAUSED";
    const ratio = data && hero ? Math.min(1, hero.skillCooldownRemaining / data.activeSkill.cooldown) : 1;
    button.style.setProperty("--cooldown", ratio.toString());
  }
}

function setText(root: HTMLElement, key: string, value: string): void {
  const element = root.querySelector<HTMLElement>(`[data-hud='${key}']`);
  if (element) element.textContent = value;
}

function shortFormationName(formationId: string): string {
  if (formationId === "shieldwall") return "盾牆";
  if (formationId === "protect") return "護弓";
  return "標準";
}
