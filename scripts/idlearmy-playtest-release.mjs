import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath, URL } from "node:url";
import { argv, env } from "node:process";

const record = new URL("../docs/dev-control/playtest-release.json", import.meta.url);
const branch = env.SOURCE_BRANCH ?? "nightly/idlearmy-v4-v01";

export function formatPlaytestCompletion(date) {
  const local = new Date(date.getTime() + 8 * 60 * 60 * 1000).toISOString().slice(0, 19);
  return { playtestVersion: local.slice(2, 16).replace(/\D/g, ""), completedAt: `${local}+08:00` };
}

export function readPlaytestRelease() {
  let data;
  try {
    data = JSON.parse(readFileSync(record, "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
  const stamp = formatPlaytestCompletion(new Date(data.completedAt));
  if (stamp.playtestVersion !== data.playtestVersion || stamp.completedAt !== data.completedAt ||
      typeof data.rulesVersion !== "string" ||
      !(data.rulesVersion.startsWith("v4-") || ["v43-soldiers-2-111111","v43-soldiers-27-111111","v43-soldiers-46-hold-111111"].includes(data.rulesVersion)) ||
      typeof data.summary !== "string" || !data.summary.trim()) throw new Error("Invalid IDLEARMY playtest release");
  return data;
}

if (argv[1] && fileURLToPath(import.meta.url) === argv[1]) {
  const release = readPlaytestRelease();
  if (!release || !/^[a-f0-9]{40}$/.test(env.SOURCE_SHA ?? ""))
    throw new Error("The build requires a dated playtest release and its full source SHA");
  writeFileSync("dist/playtest-build.json", JSON.stringify({ ...release, commit: env.SOURCE_SHA, branch }) + "\n");
}
