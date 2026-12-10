import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";

const codePaths = ["src", "scripts/idlearmy-headless.ts", "scripts/battle-build-identity.mjs", "vite.config.ts", "package-lock.json", "package.json"];

export function buildIdentity() {
  try {
    const commit = execFileSync("git", ["rev-parse", "HEAD"], {
      encoding: "utf8", stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    const state = spawnSync("git", ["status", "--porcelain", "--untracked-files=normal", "--", ...codePaths], { encoding: "utf8" });
    const tree = execFileSync("git", ["ls-tree", commit, "--", ...codePaths], { stdio: ["ignore", "pipe", "ignore"] });
    return {
      commit, dirty: state.status === 0 ? Boolean(state.stdout.trim()) : null,
      sourceHash: createHash("sha256").update(tree).digest("hex"),
    };
  } catch {
    return { commit: null, dirty: null, sourceHash: null };
  }
}
