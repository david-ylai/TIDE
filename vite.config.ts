import { defineConfig } from "vite";
import { buildIdentity } from "./scripts/battle-build-identity.mjs";
import { readPlaytestRelease } from "./scripts/idlearmy-playtest-release.mjs";

export default defineConfig({
  define: {
    __IDLEARMY_BUILD__: JSON.stringify(buildIdentity()),
    __IDLEARMY_PLAYTEST__: JSON.stringify(readPlaytestRelease()),
  },
  server: {
    host: "127.0.0.1",
    port: 5173
  }
});
