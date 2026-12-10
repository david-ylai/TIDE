/* global document */
import { dashboardData } from "./model.mjs";

function mount() {
  const data = JSON.parse(document.getElementById("snapshot").textContent);
  const labels = {
    NOT_STARTED: "未開始", IN_PROGRESS: "開發中", PARTIAL: "部分完成", IMPLEMENTED: "已實作", BLOCKED: "受阻",
    NOT_TESTED: "未測試", PASSED: "測試通過", FAILED: "測試失敗", NOT_APPLICABLE: "不適用",
    NOT_REVIEWED: "未驗收", PENDING_REVIEW: "待驗收", NEED_EVIDENCE: "證據不足", APPROVED: "正式通過",
    REJECTED: "退回修正", MANUAL_REVIEW_REQUIRED: "待人工驗收", REVALIDATION_REQUIRED: "需重新驗收",
  };
  const el = (tag, content = "", cls = "") => {
    const node = document.createElement(tag);
    node.textContent = content;
    node.className = cls;
    return node;
  };
  const all = data.rows;
  const shadow = data.impact;
  if (shadow) {
    const box = document.getElementById("impact");
    box.hidden = false;
    const labels = {
      DIRECT_CHANGE: "直接變更",
      TECHNICAL_DEPENDENCY_CHANGE: "技術依賴變更",
      UNKNOWN_REVALIDATION: "範圍未確認，需複驗",
      NO_CHANGE_DETECTED: "試行範圍未偵測變更",
    };
    const list = document.getElementById("impact-rows");
    document.getElementById("impact-scope").textContent = shadow.unavailable
      ? "無法核對 Git 來源。正式驗收欄與開工閘門不受影響。"
      : "候選 " + shadow.candidate.slice(0, 8) + "。只比較已提交內容，不影響正式驗收或開工閘門。" +
        (shadow.worktreeDirty ? "生成快照時另有未提交內容，不在影子比較範圍。" : "");
    for (const row of shadow.tasks) {
      const approvals = row.history.filter((r) => r.result === "APPROVED")
        .map((r) => r.version.commit.slice(0, 8));
      list.append(el("li", row.id + "｜歷史通過：" + (approvals.join("、") || "無") +
        "｜" + row.criteria.map((c) => c.id + "：" + labels[c.outcome]).join("；")));
    }
  }
  const count = (f) => all.filter(f).length;
  const tests = (row) => row.testing === "PASSED";
  const implemented = (row) => row.implementation === "IMPLEMENTED";
  const verified = (row) => row.approved;
  const status = (row, ...values) => row.reviewStates.some((s) => values.includes(s));
  const rates = (n) => data.established ? (100 * n / data.expectedCount).toFixed(1) + "%" : "—";
  document.getElementById("baseline").textContent = data.established
    ? "正式基準 · " + data.expectedCount + " 節點"
    : "正式清單尚未完整建立 · " + (data.baseline === "DRAFT" ? "DRAFT 候選 " : "已匯入 ") +
      all.length + "／" + data.expectedCount;
  const metrics = document.getElementById("metrics");
  for (const [name, value, percent] of [
    ["正式節點總數", data.established ? data.expectedCount : "未確認"],
    ["已實作", count(implemented), rates(count(implemented))],
    ["測試通過", count(tests), rates(count(tests))],
    ["正式驗收", count(verified), rates(count(verified))],
    ["開發中", count((r) => ["IN_PROGRESS", "PARTIAL"].includes(r.implementation))],
    ["待驗收", count((r) => status(r, "PENDING_REVIEW", "MANUAL_REVIEW_REQUIRED"))],
    ["證據不足", count((r) => status(r, "NEED_EVIDENCE"))],
    ["退回修正", count((r) => status(r, "REJECTED"))],
    ["需重新驗收", count((r) => status(r, "REVALIDATION_REQUIRED"))],
    ["尚未開始", count((r) => r.implementation === "NOT_STARTED")],
    ["前置受阻", count((r) => r.implementation === "BLOCKED" || r.risks.some((s) => s.startsWith("前置尚未驗收")))],
  ]) {
    const pair = el("div");
    pair.append(el("dt", name), el("dd", String(value)));
    if (percent !== undefined) pair.append(el("small", percent));
    metrics.append(pair);
  }
  const grouped = new Map();
  for (const row of all) {
    const key = [row.phase, row.targetVersion, row.module].join(" · ");
    const items = grouped.get(key) ?? [];
    items.push(row);
    grouped.set(key, items);
  }
  const groups = document.getElementById("groups");
  for (const [key, rows] of grouped) groups.append(el("li", key + "｜實作 " + rows.filter(implemented).length +
    "／測試 " + rows.filter(tests).length + "／驗收 " + rows.filter(verified).length + "（共 " + rows.length + "）"));
  if (!grouped.size) groups.append(el("li", "尚無可分組的正式節點。"));
  const risks = document.getElementById("risks");
  for (const row of all.filter((r) => r.risks.length)) risks.append(el("li", row.id + "｜" + row.risks.join("；")));
  if (!risks.children.length) risks.append(el("li", data.established ? "目前無風險提示。" : "缺少 174 個節點的原始清單，無法確認覆蓋率。"));

  const query = document.getElementById("query"), filters = document.getElementById("filters");
  const controls = new Map();
  for (const [key, name] of [["phase", "階段"], ["module", "模組"], ["implementation", "實作"],
    ["testing", "測試"], ["reviewStates", "驗收"], ["priority", "優先順序"], ["targetVersion", "目標版本"]]) {
    const label = el("label", name), select = el("select");
    select.setAttribute("aria-label", name);
    select.append(el("option", "全部"));
    select.options[0].value = "";
    for (const value of [...new Set(all.flatMap((r) => r[key]))].sort()) {
      const option = el("option", labels[value] ?? value);
      option.value = value;
      select.append(option);
    }
    label.append(select);
    filters.append(label);
    controls.set(key, select);
  }

  const body = document.getElementById("rows"), detail = document.getElementById("detail");
  function show(row) {
    detail.replaceChildren(el("h2", row.id + "｜" + row.name), el("p", row.description), el("p", row.designSpecification),
      el("p", row.decision ?? ""));
    const section = (title, items) => {
      const list = el("ul");
      for (const item of items.length ? items : ["無"]) list.append(el("li", item));
      detail.append(el("h3", title), list);
    };
    section("依賴與驗收", [
      "前置：" + (row.dependencies.join("、") || "無"),
      "規格：" + row.specificationStatus + " · 驗收：" + row.reviewType,
      "測試方式：" + row.testMethod, "證據要求：" + row.evidenceRequired]);
    section("子驗收條件", row.criteria.map((c) => c.id + "｜" + c.description +
      "｜" + (labels[c.testing] ?? c.testing) + "｜" + [c.note, ...c.evidence].filter(Boolean).join("、")));
    section("程式與證據", [...row.files.map((f) => f.path + (f.line ? ":" + f.line : "") + " " + f.symbols.join("、")),
      ...row.evidence, ...row.testRuns.map((t) => t.command + " → " + t.result + " " + t.evidence.join("、"))]);
    section("問題與修正", [...row.issues, ...row.specConflicts, ...row.fixes, ...row.risks]);
    section("外部驗收歷程", row.history.map((r) =>
      r.date + " · " + r.channel + " · " + r.reviewer + " · " + r.source + " · " + r.result +
      (r.sourceType === "CONVERSATION" ? " · 對話採認" : " · 檔案回執") +
      " · " + r.version.label + "/" + r.version.commit.slice(0, 7) + " · " + r.summary + " · " + r.fixes.join("、")));
  }
  function render() {
    const needle = query.value.trim().toLowerCase();
    const rows = all.filter((r) => (r.id + " " + r.name).toLowerCase().includes(needle) &&
      [...controls].every(([key, input]) => !input.value || [r[key]].flat().includes(input.value)));
    body.replaceChildren();
    detail.replaceChildren(el("h2", "節點明細"), el("p", rows.length ? "選取節點查看詳細資料。" : "沒有符合條件的節點。"));
    if (!rows.length) {
      const tr = el("tr"), td = el("td", "沒有符合條件的正式節點。");
      td.colSpan = 7;
      tr.append(td); body.append(tr);
    }
    for (const row of rows) {
      const tr = el("tr"), key = el("td"), button = el("button", row.id + " " + row.name);
      button.type = "button";
      button.addEventListener("click", () => show(row));
      key.append(button);
      tr.append(key);
      for (const value of [row.phase, row.module, labels[row.implementation], labels[row.testing],
        row.approved ? "正式通過" : row.reviewStates.map((s) => labels[s]).join("／"), row.targetVersion])
        tr.append(el("td", value));
      body.append(tr);
    }
  }
  query.addEventListener("input", render);
  filters.addEventListener("change", render);
  render();
}

export function makeDashboard(master, status, impact) {
  const json = JSON.stringify({ ...dashboardData(master, status), impact }).replaceAll("<", "\\u003c");
  return `<!doctype html>
<html lang="zh-Hant"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>IDLEARMY 開發總控</title>
<style>
*{box-sizing:border-box}body{margin:0;color:#202925;background:#f1f4f0;font:14px/1.5 system-ui,"Microsoft JhengHei",sans-serif}
header{background:#243a32;color:#f9fff8;padding:16px 24px}h1{font-size:22px;margin:0}h2{font-size:17px;margin:0 0 7px}h3{font-size:14px}
header p,p{margin:4px 0 0}main{max-width:1440px;margin:auto;padding:20px}section{padding:15px 0;border-bottom:1px solid #c7d1c8}
dl{display:grid;grid-template-columns:repeat(auto-fit,minmax(114px,1fr));gap:8px;margin:0}
dl div{background:#fff;border-top:2px solid #71937e;padding:8px}dd{margin:2px 0;font-size:20px;font-weight:700}
small{color:#495d50}ul{padding-left:22px}li{overflow-wrap:anywhere}label{display:grid;gap:3px}
#filters{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0}input,select,button{font:inherit;padding:6px;color:inherit}
button{cursor:pointer;border:1px solid #92a498;background:#e8f0e9;border-radius:4px}
.table{overflow:auto;background:white}table{width:100%;border-collapse:collapse}
th,td{text-align:left;padding:8px;border-bottom:1px solid #d4ddd4}th{background:#dce7dd}td:first-child{min-width:180px}
details{margin:10px 0}#detail{overflow-wrap:anywhere}
</style>
<header><h1>IDLEARMY 開發總控</h1><p id="baseline" role="status"></p></header>
<main>
<section aria-label="總體進度"><dl id="metrics"></dl></section>
<section id="impact" hidden><details><summary>驗收影響影子試行 · R001／R002</summary>
<p id="impact-scope"></p><ul id="impact-rows"></ul></details></section>
<section><details open><summary>各階段／版本／模組</summary><ul id="groups"></ul></details>
<details open><summary>開發風險</summary><ul id="risks"></ul></details></section>
<section><h2>正式節點</h2><label>Task ID 或名稱 <input id="query" type="search"></label><div id="filters"></div>
<div class="table"><table><thead><tr><th>節點</th><th>階段</th><th>模組</th><th>實作</th><th>測試</th><th>驗收</th><th>版本</th></tr></thead><tbody id="rows"></tbody></table></div></section>
<section id="detail"></section>
</main>
<script type="application/json" id="snapshot">${json}</script>
<script>(${mount.toString()})();</script>
</html>
`;
}
