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
  const recovered = run.result?.recoveredRosterIds?.length ?? 0;
  return `<div class="tf-regiment-summary"><strong>兵團戰績</strong>${promoted.map((g) => `<p>${name(g.regimentId)}領隊升至 Lv.${g.level}</p>`).join("")}<p>最多擊殺：${name(top.regimentId)} · ${top.kills} 殺</p><p>最多戰損：${name(losses.regimentId)} · ${losses.casualties} 人</p><p>傷兵返隊 ${recovered} 人 · 永久戰損 ${run.result!.casualties - recovered} 人</p><p>領隊陣亡 ${rows.filter((g) => g.leaderDied).length} 名；同一領隊於下場滿血歸隊。</p></div>`;
}
