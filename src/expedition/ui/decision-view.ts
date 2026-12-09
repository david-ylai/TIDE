import type {
  DecisionView,
  DecisionFeedback,
} from "../trials/decision-campaign";
import type { RunState } from "../model";
import { troops } from "../data/balance";
import { terrains } from "../data/terrains";
const escape = (s: string) =>
  s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll('"', "&quot;");
const button = (action: string, text: string) =>
  `<button type="button" data-action="${action}">${text}</button>`;
export const decisionSelectors = {
  feedback: "[data-decision-feedback]",
  skill: "[data-decision-skill]",
};
export function decorateDecisionView(
  root: HTMLElement,
  v: DecisionView | null | undefined,
  screen: string,
  selected?: string,
): void {
  if (!v) return;
  const heading = root.querySelector(
    ".tf-hud-stage strong,.tf-war-stage strong",
  );
  if (heading) {
    heading.textContent = v.scene.name;
    const small = document.createElement("small");
    small.textContent = `${v.round + 1}/3 · 隔離戰術試玩`;
    heading.append(small);
  }
  if (screen === "preparation")
    root
      .querySelector(".tf-canvas-wrap")
      ?.insertAdjacentHTML("afterbegin", decisionIntel(v));
  if (screen === "battle")
    root
      .querySelector("main")
      ?.insertAdjacentHTML(
        "beforeend",
        '<span class="tf-decision-skill" data-decision-skill>等待接戰</span>',
      );
  if (screen === "map") {
    root.querySelector(".tf-route-order")?.remove();
    root
      .querySelector("main")
      ?.insertAdjacentHTML("beforeend", decisionRoutes(v, selected));
    for (const el of root.querySelectorAll<HTMLButtonElement>(
      ".tf-map-node.available",
    )) {
      const route = v.routes.find((r) => r.node === el.dataset.node);
      if (!route) {
        el.disabled = true;
        el.classList.remove("available");
      } else {
        const label = el.querySelector("small");
        if (label) label.textContent = terrains[route.terrain].name;
        el.setAttribute("aria-label", route.name);
      }
    }
  }
  root
    .querySelectorAll<HTMLElement>(".tf-stage-progress span")
    .forEach((el, i) => {
      if (i >= 3) el.hidden = true;
    });
}
export function readDecisionFeedback(root: HTMLElement): DecisionFeedback {
  const form = root.querySelector<HTMLFormElement>(decisionSelectors.feedback),
    v = form ? new FormData(form) : null;
  return {
    replay: String(v?.get("replay") ?? ""),
    choice: String(v?.get("choice") ?? ""),
    next: String(v?.get("next") ?? ""),
  };
}
export function decisionIntel(v: DecisionView): string {
  return `<section class="tf-decision-intel" aria-label="戰前情報"><strong>${v.round + 1}/3 · ${escape(v.scene.name)} <small>本場起始金幣 ${v.budget} · 已花 ${v.spent}</small></strong><div>${v.scene.enemies.map((e) => `<span>${troops[e.kind].name} ${e.count}</span>`).join("")}</div><p><b>${escape(v.threat)}</b> · ${escape(v.limit)}</p><small>${escape(v.scene.hint)}</small></section>`;
}
export function decisionRoutes(v: DecisionView, selected?: string): string {
  const choice = v.routes.find((r) => r.node === selected);
  return `<section class="tf-decision-routes" aria-label="試玩分岔"><header><strong>下一場 · 選擇路線</strong><small>同一獎勵池，不同敵軍與地形</small></header><div>${v.routes.map((r) => `<button type="button" data-action="route-peek" data-node="${r.node}" aria-pressed="${r.node === selected}"><strong>${r.name} · ${terrains[r.terrain].name}</strong><span>${r.enemies}</span><small>${r.hint}</small></button>`).join("")}</div>${choice ? `<button type="button" class="tf-primary" data-action="route-enter" data-node="${choice.node}">前往${choice.name}</button>` : ""}</section>`;
}
export function decisionResult(v: DecisionView, run: RunState): string {
  const r = v.report,
    f = v.feedback;
  return `<div class="tf-panel-heading"><span class="tf-overline">${v.round + 1}/3 · 試玩戰報</span><h2>${run.result?.victory ? "戰鬥勝利" : "戰鬥失利"}</h2></div><div class="tf-scroll tf-result-content"><ul class="tf-decision-stories">${r?.stories.map((s) => `<li>${escape(s)}</li>`).join("") ?? ""}</ul><dl><div><dt>擊敗敵軍</dt><dd>${run.result?.kills ?? 0}</dd></div><div><dt>普通士兵傷亡／返隊</dt><dd>${run.result?.casualties ?? 0}／${r?.recovered ?? 0}</dd></div><div><dt>獲得金幣</dt><dd>+${run.result?.gold ?? 0}</dd></div></dl><details><summary>能力與技能戰果</summary><p>技能命中 ${r?.skillHits ?? 0} 人次 · 傷害 ${Math.round(r?.skillDamage ?? 0)}</p><p>盾陣保護 ${r?.protectedHits ?? 0} 次受擊 · 騎兵整隊 ${r?.reforms ?? 0} 次</p></details>${
    v.complete
      ? `<form data-decision-feedback class="tf-decision-feedback"><h3>三場試玩記錄</h3><label>最想重打哪場？<select name="replay"><option value="">請選擇</option>${[
          "正面交鋒",
          "側翼／林緣",
          "窄橋拒騎",
          "都不想重打",
        ]
          .map((s, i) => {
            const value = i === 3 ? "none" : String(i);
            return `<option value="${value}" ${f?.replay === value ? "selected" : ""}>${s}</option>`;
          })
          .join(
            "",
          )}</select></label><label>哪個選擇最有感？<textarea name="choice" maxlength="240" rows="2">${escape(f?.choice ?? "")}</textarea></label><label>下次想怎麼配？<textarea name="next" maxlength="240" rows="2">${escape(f?.next ?? "")}</textarea></label>${button("trial-feedback", "儲存試玩記錄")}</form>`
      : ""
  }${v.notice ? `<p role="status">${escape(v.notice)}</p>` : ""}</div><div class="tf-panel-foot tf-decision-actions">${run.result?.victory && v.round < 2 ? '<button type="button" data-action="next" class="tf-primary">選擇下一場能力</button>' : ""}${button("trial-replay", "重打本場")}${button("trial-rebuild", "重新配兵")}${button("trial-restart", "重新三場")}</div>`;
}
