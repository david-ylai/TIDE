import { allRunUpgrades as runUpgrades } from "../data/basic-upgrades";
import type { RunState } from "../model";

const icon = (name: string) =>
  `<i data-lucide="${name}" aria-hidden="true"></i>`;
export function abilityCards(run: RunState): string {
  const owned = runUpgrades.filter((d) => (run.runUpgrades[d.id] ?? 0) > 0);
  if (!owned.length) return '<p class="tf-ability-empty">尚未取得遠征能力</p>';
  return owned
    .map((d) => {
      const count = run.runUpgrades[d.id];
      return `<article class="tf-owned-ability" data-owned-upgrade="${d.id}" title="${d.trigger}；${d.stacking}；上限 ${d.cap}">${icon(d.presentationKey)}<div><strong>${d.name}<small>${count} / ${d.maxStacks} 層</small></strong><p>${d.description}</p><small>${count < d.maxStacks ? `下層：${d.stacking}` : "已達上限"}</small></div></article>`;
    })
    .join("");
}
export function rewardPanel(run: RunState): string {
  const offer = run.pendingOffer!;
  return `<div class="tf-panel-heading"><span class="tf-overline">${icon("sparkles")}勝利恩賜 · 免費三選一</span><h2>軍團的新力量</h2></div><div class="tf-scroll tf-rewards" aria-label="軍團能力選擇">${offer.candidates
    .map((id) => {
      const d = runUpgrades.find((u) => u.id === id)!;
      const next = (run.runUpgrades[id] ?? 0) + 1;
      return `<article class="tf-reward-card ${d.rarity}" data-reward-card="${id}"><header>${icon(d.presentationKey)}<strong>${d.name}</strong><small>${d.rarity === "rare" ? "稀有" : "戰術"}</small></header><p>${d.description}</p><div class="tf-reward-detail"><span>第 ${next} / ${d.maxStacks} 層</span><span>${d.tags.map((tag) => ({ infantry: "步兵", spearman: "長槍兵", archer: "弓兵", cavalry: "騎兵", warrior: "戰士", ranger: "遊俠", mage: "法師", army: "全軍" })[tag]).join(" · ")}</span></div><button type="button" class="tf-primary" data-action="reward" data-offer="${offer.offerId.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;")}" data-upgrade="${id}" aria-label="選擇${d.name}" title="${d.trigger}；${d.cooldown}；${d.cap}">${icon("plus")}選擇 · 免費</button></article>`;
    })
    .join("")}</div>`;
}
