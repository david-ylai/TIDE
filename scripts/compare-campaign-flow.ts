import { readFileSync, writeFileSync } from "node:fs";
interface Row {
  hero: string;
  stage: number;
  victory: boolean;
  reason: string;
  seconds: number;
  kills: number;
  casualties: number;
  remaining: number;
  army: number;
  settledGold: number;
}
const beforePath =
  process.argv[2] ?? "docs/rework/baseline-campaign-before-flow.json";
const afterPath =
  process.argv[3] ?? "docs/rework/baseline-campaign-after-flow.json";
const before: Row[] = JSON.parse(readFileSync(beforePath, "utf8")).rows;
const after: Row[] = JSON.parse(readFileSync(afterPath, "utf8")).rows;
const rows = before.map((old) => {
  const current = after.find(
    (r) => r.hero === old.hero && r.stage === old.stage,
  );
  return {
    hero: old.hero,
    stage: old.stage,
    before: old,
    after: current ?? null,
    differences: current
      ? {
          seconds: current.seconds - old.seconds,
          casualties: current.casualties - old.casualties,
          kills: current.kills - old.kills,
          remaining: current.remaining - old.remaining,
          army: current.army - old.army,
          gold: current.settledGold - old.settledGold,
        }
      : null,
  };
});
const complete =
  before.length === 45 &&
  after.length === 45 &&
  rows.every((r) => r.after !== null) &&
  new Set(after.map((r) => `${r.hero}/${r.stage}`)).size === 45;
const regressions = rows.filter(
  (r) => r.before.victory && r.after && !r.after.victory,
);
writeFileSync(
  "docs/rework/campaign-flow-diff.json",
  JSON.stringify(
    {
      beforePath,
      afterPath,
      complete,
      changedRows: rows.filter(
        (r) => JSON.stringify(r.before) !== JSON.stringify(r.after),
      ).length,
      victoryRegressions: regressions.map((r) => ({
        hero: r.hero,
        stage: r.stage,
      })),
      rows,
    },
    null,
    2,
  ) + "\n",
);
const text = [
  "# 戰役前後差異",
  "",
  "相同購買輪替、技能每20tick、無run effects。表格秒數顯示至小數一位，JSON保留完整數值。",
  "",
  "| 英雄 | 關卡 | 結果（前→後） | 秒數（前→後） | 傷亡（前→後） | 擊殺（前→後） | 存活（前→後） | 名冊（前→後） |",
  "| --- | ---: | --- | --- | --- | --- | --- | --- |",
  ...rows.map(
    (r) =>
      `| ${r.hero} | ${r.stage} | ${r.before.reason} → ${r.after?.reason ?? "缺少"} | ${r.before.seconds.toFixed(1)} → ${r.after?.seconds.toFixed(1) ?? "-"} | ${r.before.casualties} → ${r.after?.casualties ?? "-"} | ${r.before.kills} → ${r.after?.kills ?? "-"} | ${r.before.remaining} → ${r.after?.remaining ?? "-"} | ${r.before.army} → ${r.after?.army ?? "-"} |`,
  ),
  "",
  `完整45場：${complete}；由勝轉敗：${regressions.length}。名冊與金幣差異亦保存在JSON。`,
].join("\n");
writeFileSync("docs/rework/CAMPAIGN-FLOW-DIFF.md", text + "\n");
console.log(
  JSON.stringify({
    complete,
    regressions: regressions.length,
    changedRows: rows.filter(
      (r) => JSON.stringify(r.before) !== JSON.stringify(r.after),
    ).length,
  }),
);
if (!complete || regressions.length) process.exitCode = 1;
