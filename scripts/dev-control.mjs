/* global console, process */
import { existsSync, lstatSync, realpathSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, URL } from "node:url";
import { parseArgs } from "node:util";
import { makeDashboard } from "./dev-control/dashboard.mjs";
import { exportReview, importReview, readWorkspace, revalidate } from "./dev-control/workspace.mjs";
import { dashboardData } from "./dev-control/model.mjs";

const root = realpathSync(fileURLToPath(new URL("..", import.meta.url)));
try {
  const { positionals: [command, ...args], values } = parseArgs({
    allowPositionals: true,
    options: { base: { type: "string" }, candidate: { type: "string" }, "confirm-external": { type: "boolean" } },
  });
  if (values.candidate !== undefined && command !== "impact") throw new Error("--candidate 僅供 impact 使用");
  const workspace = readWorkspace(root, { allowStale: ["revalidate", "dashboard", "status", "history", "impact"].includes(command) });
  const { master, status, stale } = workspace;
  if (command === "check" && !args.length) {
    const label = master.baseline === "DRAFT" ? "候選匯入" : "清單匯入";
    console.info(`一致性檢查通過；${master.baseline}，${label} ${master.tasks.length}/${master.expectedCount}${master.baseline === "ESTABLISHED" ? "" : "，正式基準未建立"}`);
  } else if (command === "impact" && !args.length) {
    const { assessReviewImpact } = await import("./dev-control/review-impact.mjs");
    console.info(JSON.stringify(assessReviewImpact(root, workspace, values), null, 2));
  } else if (["status", "dashboard"].includes(command) && !args.length) {
    for (const { id, channel } of stale)
      status.tasks.find((s) => s.id === id).reviews[channel] = "REVALIDATION_REQUIRED";
    if (command === "status") console.info(JSON.stringify(dashboardData(master, status), null, 2));
    else {
      const path = join(root, "DEV_DASHBOARD.html");
      if (existsSync(path) && lstatSync(path).isSymbolicLink()) throw new Error("儀表板不可寫入連結");
      let impact;
      try {
        const { assessReviewImpact } = await import("./dev-control/review-impact.mjs");
        impact = assessReviewImpact(root, workspace);
      } catch {
        impact = { mode: "SHADOW_ONLY", tasks: [], unavailable: true };
      }
      writeFileSync(path, makeDashboard(master, status, impact), "utf8");
      console.info(path);
    }
    if (stale.length) console.info("顯示為需重新驗收；執行 revalidate 後才寫入狀態。");
  } else if (command === "export" &&
    ((["management", "candidate", "baseline"].includes(args[0]) && args.length === 1) ||
      (["task", "phase"].includes(args[0]) && args.length === 2))) {
    console.info(exportReview(root, workspace, args[0], args[1], values.base));
  } else if (command === "import-review" && args.length === 1 && values["confirm-external"]) {
    const recorded = importReview(root, workspace, args[0].replaceAll("\\", "/"));
    console.info("保存外部驗收 " + recorded.id + "；未修改 NEXT_TASK.md。");
  } else if (command === "revalidate" && !args.length) {
    console.info("標記需重新驗收：" + revalidate(root, workspace).length + " 筆；保留歷史。");
  } else if (command === "history" && args.length <= 1) {
    const rows = status.reviews.filter((r) => !args.length || r.taskId === args[0]);
    console.info("# 外部驗收紀錄");
    if (!rows.length) console.info("\n目前沒有符合條件的外部驗收。");
    for (const r of rows) console.info("\n## " + r.id + " · " + r.taskId + "\n\n" + JSON.stringify(r, null, 2));
  } else throw new Error("用法：check | status | dashboard | impact [--base <SHA> --candidate <SHA>] | export management | export candidate | export baseline | export task <ID> | export phase <階段> [--base <commit>] | import-review <專案內JSON> --confirm-external | revalidate | history [ID]");
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
