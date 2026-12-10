import { execFileSync, spawnSync } from "node:child_process";

export function buildIdentity() {
  try {
    const commit = execFileSync("git", ["rev-parse", "HEAD"], {
      encoding: "utf8", stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    const state = spawnSync("git", ["status", "--porcelain", "--untracked-files=normal", "--",
      "src", "scripts/idlearmy-headless.ts", "scripts/battle-build-identity.mjs", "vite.config.ts"], { encoding: "utf8" });
    return { commit, dirty: state.status === 0 ? Boolean(state.stdout.trim()) : null };
  } catch {
    return { commit: null, dirty: null };
  }
}
