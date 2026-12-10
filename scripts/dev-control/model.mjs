export const STATES = {
  implementation: ["NOT_STARTED", "IN_PROGRESS", "PARTIAL", "IMPLEMENTED", "BLOCKED"],
  testing: ["NOT_TESTED", "PASSED", "FAILED", "PARTIAL", "NOT_APPLICABLE"],
  review: ["NOT_REVIEWED", "PENDING_REVIEW", "NEED_EVIDENCE", "APPROVED", "REJECTED",
    "MANUAL_REVIEW_REQUIRED", "REVALIDATION_REQUIRED"],
};
export const CHANNELS = ["CHATGPT", "MANUAL"];
export const SOURCE_SCOPE = "NON_MANAGEMENT_V1";
export const EXTERNAL_RESULTS = ["APPROVED", "REJECTED", "NEED_EVIDENCE", "MANUAL_REVIEW_REQUIRED"];
export const isText = (x) => typeof x === "string" && x.trim().length > 0;
const list = (x) => Array.isArray(x) ? x : [];
const textList = (x) => Array.isArray(x) && x.every(isText);
const object = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const idOk = (x) => isText(x) && !/\s|[/\\]/.test(x);
const sha = (x, size) => typeof x === "string" && x.length === size && /^[a-f0-9]+$/i.test(x);
const dateOk = (x) => typeof x === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x) &&
  !Number.isNaN(Date.parse(x)) && new Date(x).toISOString().slice(0, 10) === x;
export const requiredChannels = (task) => task.reviewType === "MIXED" ? CHANNELS : [task.reviewType];
const conversation = (review) => review.sourceType === "CONVERSATION" && review.confirmedBy === "USER";
const versionOk = (review) => {
  const v = review.version;
  return object(v) && isText(v.label) && sha(v.commit, 40) &&
    (sha(v.digest, 64) || (conversation(review) && v.digest === undefined));
};
const reviewSourceOk = (review) =>
  (review.sourceType === undefined && typeof review.allowNext === "boolean") ||
  (conversation(review) && (review.allowNext === undefined || typeof review.allowNext === "boolean"));

export function readChecklist(markdown) {
  const matches = [...markdown.matchAll(/^\x60{3}json[ \t]*\r?\n([\s\S]*?)^\x60{3}[ \t]*\r?$/gm)];
  if (matches.length !== 1) throw new Error("MASTER_CHECKLIST.md 必須有且只有一個 json 區塊");
  return JSON.parse(matches[0][1]);
}

function unique(items, label, errors, pattern = idOk) {
  const map = new Map();
  for (const item of items) {
    if (!object(item) || !pattern(item.id)) errors.push(label + "：缺少有效 ID");
    else if (map.has(item.id)) errors.push(label + "：重複 ID " + item.id);
    else map.set(item.id, item);
  }
  return map;
}

export function reviewErrors(review, task, entry) {
  if (!object(review)) return ["驗收結果必須為 JSON 物件"];
  const errors = [];
  if (!idOk(review.id) || review.taskId !== task.id || !requiredChannels(task).includes(review.channel) ||
      !isText(review.reviewer) || !isText(review.source) || !dateOk(review.date) ||
      !versionOk(review) || !EXTERNAL_RESULTS.includes(review.result) ||
      !textList(review.fixes) || !reviewSourceOk(review) ||
      !isText(review.summary) || !Array.isArray(review.criteria)) errors.push("驗收來源、版本、狀態或欄位不完整");
  if (review.result !== "APPROVED" && review.allowNext) errors.push("未通過的驗收不得放行");
  const checks = unique(list(review.criteria), "驗收子條件", errors);
  const known = new Set(task.criteria.map((c) => c.id));
  for (const [id, c] of checks) {
    if (!known.has(id) || !["PASS", "FAIL", "NOT_CHECKED"].includes(c.result) || !textList(c.evidence) ||
        !isText(c.note) || (c.result === "PASS" && !c.evidence.length)) errors.push("無效驗收子條件 " + id);
  }
  for (const c of task.criteria) {
    if (!checks.has(c.id)) errors.push("缺少驗收子條件 " + c.id);
    if (review.result === "APPROVED" && c.required && checks.get(c.id)?.result !== "PASS")
      errors.push("必要子條件未通過 " + c.id);
  }
  if (review.result === "APPROVED" && [...checks.values()].some((c) => c.result === "FAIL"))
    errors.push("含失敗子條件，不可標記通過");
  if (entry && review.result === "APPROVED") {
    if (entry.implementation !== "IMPLEMENTED" || !["PASSED", "NOT_APPLICABLE"].includes(entry.testing) ||
        task.specificationStatus !== "CONFIRMED" || !entry.files.length || !entry.evidence.length ||
        entry.specConflicts.length) errors.push("實作、測試、規格或證據不足，不能驗收通過");
    for (const c of task.criteria.filter((c) => c.required))
      if (!entry.criteria.some((k) => k.id === c.id && ["PASSED", "NOT_APPLICABLE"].includes(k.testing)))
        errors.push("實作端必要子條件未驗證 " + c.id);
  }
  return errors;
}

export function validate(master, status) {
  const errors = [];
  if (!object(master) || master.schemaVersion !== 1 || master.expectedCount !== 174 ||
      !["MISSING_SOURCE", "DRAFT", "IMPORTING", "ESTABLISHED"].includes(master.baseline) || !Array.isArray(master.tasks))
    errors.push("清單格式、版本或預期數量不合法");
  if (!object(status) || status.schemaVersion !== 1 || !Array.isArray(status.tasks) || !Array.isArray(status.reviews))
    errors.push("DEV_STATUS 格式或版本不合法");
  if (errors.length) return errors;
  if (master.baseline === "MISSING_SOURCE" && (master.tasks.length || master.source !== null))
    errors.push("尚未取得原表時不得建立暫定正式節點");
  if (master.baseline !== "MISSING_SOURCE" &&
      (!object(master.source) || !isText(master.source.path) || !isText(master.source.version) ||
      !sha(master.source.sha256, 64))) errors.push("原表來源、版本或 SHA-256 不完整");
  if (master.baseline === "ESTABLISHED" && master.source?.format === "RECONSTRUCTED_174") {
    const adoption = master.source.adoption;
    if (!object(adoption) || adoption.authority !== "USER" || !dateOk(adoption.date) || !isText(adoption.decision))
      errors.push("缺少使用者採用重建清單的決議");
  }
  if (master.tasks.length > master.expectedCount ||
      (["DRAFT", "ESTABLISHED"].includes(master.baseline) && master.tasks.length !== master.expectedCount))
    errors.push("正式節點數與 174 筆基準不一致");
  const tasks = unique(master.tasks, "正式清單", errors);
  const states = unique(status.tasks, "狀態檔", errors);
  const history = unique(status.reviews, "驗收紀錄", errors);
  const marks = new Map();
  function visit(id, trail) {
    if (marks.get(id) === "done") return;
    if (marks.get(id) === "visiting") {
      errors.push("循環依賴：" + [...trail, id].join(" → "));
      return;
    }
    const task = tasks.get(id);
    if (!task) return;
    marks.set(id, "visiting");
    for (const dep of list(task.dependencies)) {
      if (!tasks.has(dep)) errors.push(id + "：未知依賴 " + dep);
      else visit(dep, [...trail, id]);
    }
    marks.set(id, "done");
  }
  for (const [id, task] of tasks) {
    visit(id, []);
    if (["name", "phase", "module", "description", "designSpecification", "priority", "testMethod",
      "evidenceRequired", "targetVersion"].some((k) => !isText(task[k])) ||
      !["DRAFT", "CONFIRMED", "PROVISIONAL", "UNCONFIRMED"].includes(task.specificationStatus) ||
      !["CHATGPT", "MANUAL", "MIXED"].includes(task.reviewType) ||
      !textList(task.dependencies) || new Set(task.dependencies).size !== task.dependencies.length ||
      !Array.isArray(task.criteria) || !task.criteria.length) errors.push(id + "：缺少必要規格欄位");
    const checks = unique(list(task.criteria), id + " 子條件", errors);
    for (const [key, c] of checks)
      if (!key.startsWith(id + "-") || !isText(c.description) || typeof c.required !== "boolean")
        errors.push(id + "：無效子條件 " + key);
    const s = states.get(id);
    if (!s) {
      errors.push(id + "：缺少狀態紀錄");
      continue;
    }
    if (master.baseline === "DRAFT" &&
        (task.specificationStatus !== "DRAFT" || CHANNELS.some((ch) => s.reviews?.[ch] === "APPROVED")))
      errors.push(id + "：候選基準必須保留 DRAFT，不得正式通過");
    if (s.name !== task.name || !STATES.implementation.includes(s.implementation) ||
        !STATES.testing.includes(s.testing) || CHANNELS.some((ch) => !STATES.review.includes(s.reviews?.[ch])) ||
        !dateOk(s.updatedAt) || !(s.version === null ||
          (object(s.version) && isText(s.version.label) && sha(s.version.commit, 40) &&
            (s.version.sourceScope === undefined || s.version.sourceScope === SOURCE_SCOPE))) ||
        !["issues", "fixes", "specConflicts", "evidence"].every((k) => textList(s[k])) ||
        !Array.isArray(s.criteria) || !Array.isArray(s.files) || !Array.isArray(s.testRuns))
      errors.push(id + "：狀態、日期或資料欄位不合法");
    const results = unique(list(s.criteria), id + " 子條件狀態", errors);
    if (results.size !== checks.size || [...checks.keys()].some((key) => !results.has(key)))
      errors.push(id + "：子條件狀態與正式規格不一致");
    for (const [key, c] of results)
      if (!checks.has(key) || !STATES.testing.includes(c.testing) || typeof c.note !== "string" ||
          !textList(c.evidence) || (c.testing === "PASSED" && !c.evidence.length) ||
          (c.testing === "NOT_APPLICABLE" && !isText(c.note)))
        errors.push(id + "：子條件狀態或證據不合法 " + key);
    if (list(s.files).some((f) => !object(f) || !isText(f.path) || !textList(f.symbols) ||
        !(f.line === undefined || (Number.isInteger(f.line) && f.line >= 1))) ||
        new Set(list(s.files).map((f) => f?.path)).size !== list(s.files).length ||
        list(s.testRuns).some((t) => !object(t) || !isText(t.command) || !isText(t.result) || !textList(t.evidence)))
      errors.push(id + "：程式位置或測試指令／結果不合法");
    if (s.testing === "PASSED" && !list(s.testRuns).length) errors.push(id + "：缺少測試執行結果");
    if (s.testing === "NOT_APPLICABLE" && !isText(s.testNote)) errors.push(id + "：缺少不適用理由");
    for (const ch of CHANNELS) {
      const latest = [...history.values()].findLast((r) => r.taskId === id && r.channel === ch);
      const state = s.reviews?.[ch];
      if (EXTERNAL_RESULTS.includes(state) && state !== "MANUAL_REVIEW_REQUIRED" && latest?.result !== state)
        errors.push(id + "：" + ch + " 無相符的外部驗收紀錄");
      if (state === "APPROVED" && latest && Array.isArray(task.criteria) &&
          Array.isArray(s.files) && Array.isArray(s.evidence) && Array.isArray(s.specConflicts) && Array.isArray(s.criteria))
        errors.push(...reviewErrors(latest, task).map((x) => id + "：" + x));
    }
  }
  for (const id of states.keys()) if (!tasks.has(id)) errors.push("沒有對應正式節點：" + id);
  for (const review of history.values()) {
    const task = tasks.get(review.taskId);
    if (!task) errors.push("驗收紀錄無對應正式節點：" + review.id);
    else if (!Array.isArray(task.criteria) || !requiredChannels(task).includes(review.channel) ||
             !versionOk(review) || !EXTERNAL_RESULTS.includes(review.result) ||
             !isText(review.source) || !isText(review.reviewer) || !dateOk(review.date) ||
             !Array.isArray(review.criteria) || !textList(review.fixes) || !reviewSourceOk(review))
      errors.push("歷史驗收缺少來源、版本或內容：" + review.id);
  }
  return errors;
}

export const approved = (t, s) => requiredChannels(t).every((channel) => s.reviews[channel] === "APPROVED");

export function dashboardData(master, status) {
  const byId = new Map(status.tasks.map((s) => [s.id, s]));
  const specs = new Map(master.tasks.map((t) => [t.id, t]));
  return {
    expectedCount: master.expectedCount,
    baseline: master.baseline,
    established: master.baseline === "ESTABLISHED",
    rows: master.tasks.map((task) => {
      const s = byId.get(task.id), reviews = requiredChannels(task).map((c) => s.reviews[c]);
      const isApproved = approved(task, s);
      const missing = task.dependencies.filter((id) => !approved(specs.get(id), byId.get(id)));
      const risks = [];
      if (s.implementation === "IMPLEMENTED" && !["PASSED", "NOT_APPLICABLE"].includes(s.testing))
        risks.push("已實作，測試未完成");
      if (s.testing === "PASSED" && !isApproved) risks.push("已測試，尚未正式驗收");
      if (reviews.includes("NEED_EVIDENCE") || (s.implementation === "IMPLEMENTED" && !s.evidence.length))
        risks.push("驗收證據不足");
      if (missing.length) risks.push("前置尚未驗收：" + missing.join("、"));
      if (reviews.includes("REVALIDATION_REQUIRED")) risks.push("需要重新驗收");
      if (task.specificationStatus !== "CONFIRMED") risks.push("設計待確認");
      if (s.specConflicts.length) risks.push("與正式規格不一致");
      const history = status.reviews.filter((r) => r.taskId === task.id);
      return { ...task, ...s, criteria: task.criteria.map((c) =>
        ({ ...c, ...s.criteria.find((sc) => sc.id === c.id) })),
      reviewStates: reviews, approved: isApproved, risks, history };
    }),
  };
}
