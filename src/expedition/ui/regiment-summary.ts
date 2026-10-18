import type { RunState } from "../model";
import { troops } from "../data/balance";
export function regimentSummary(run: RunState): string {
  const rows = run.result?.regimentProgress;
  if (!rows?.length) return "";
  const name = (id: string) => {
    const g = run.regiments?.find((g) => g.regimentId === id);
    return g ? troops[g.kind].name + "團" : "兵團";
  };
  const promoted = rows.filter((g) => g.level > g.fromLevel),
    top = [...rows].sort((a, b) => b.kills - a.kills)[0],
    losses = [...rows].sort((a, b) => b.casualties - a.casualties)[0];
  return `<div class="tf-regiment-summary"><strong>兵團戰績</strong>${promoted.map((g) => `<p>${name(g.regimentId)}升至 Lv.${g.level}</p>`).join("")}<p>最多擊殺：${name(top.regimentId)} · ${top.kills} 殺</p><p>最多傷兵：${name(losses.regimentId)} · ${losses.casualties} 人</p></div>`;
}
